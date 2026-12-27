import { TemporalWorldStateEngine } from './temporalWorldState';
import type { WorldAssertion, WorldEntity, WorldFact, WorldReviewStatus } from './temporalWorldState';
export type EnvironmentalActivityStatus = 'planned'|'active'|'paused'|'completed'|'cancelled'|'disputed';
export type EnvironmentalModality = 'sound'|'sight'|'smell'|'touch'|'other';
export type EnvironmentalChannel = 'on_site'|'phone_audible'|'visible_from_location';
export interface EnvironmentalObservation { id:string; modality:EnvironmentalModality; description:string; channels?:EnvironmentalChannel[]; }
export interface EnvironmentalActivityInput {
 id:string; name:string; description?:string; locationIds:string[]; responsibleOrganizationId?:string;
 status:EnvironmentalActivityStatus; validFrom:number; source:string; assertion?:WorldAssertion;
 confidence?:number; reviewStatus?:WorldReviewStatus; observations?:EnvironmentalObservation[];
}
export interface EnvironmentalGroundingOptions { locationIds?:string[]; queryText?:string; asOf?:number; maxActivities?:number; }
const TAG='environmental-activity', STATUS='environmental.status', OBS='environmental.observation';
const safe=(s:string)=>s.normalize('NFKC').trim().replace(/[^\p{L}\p{N}._:-]+/gu,'-').replace(/^-+|-+$/g,'');
function parseObservation(f:WorldFact):(EnvironmentalObservation&{channels:EnvironmentalChannel[]})|null {
 try { const v=JSON.parse(f.object); if(!v||typeof v.id!=='string'||typeof v.description!=='string'||!['sound','sight','smell','touch','other'].includes(v.modality))return null;
 const channels=Array.isArray(v.channels)?v.channels.filter((c:string)=>['on_site','phone_audible','visible_from_location'].includes(c)):[];
 return {id:v.id,modality:v.modality,description:v.description,channels}; } catch{return null;}
}
/** Stores source-backed activity records in the existing temporal world ledger. */
export function registerEnvironmentalActivity(world:TemporalWorldStateEngine,input:EnvironmentalActivityInput):WorldEntity {
 if(!input.id.trim()||!input.name.trim()||!input.source.trim())throw new Error('Environmental activity id, name, and source are required.');
 if(!input.locationIds.length)throw new Error('Environmental activity requires exact location IDs.');
 if(!Number.isFinite(input.validFrom))throw new Error('Environmental activity validFrom must be a finite fictional timestamp.');
 if(!['planned','active','paused','completed','cancelled','disputed'].includes(input.status))throw new Error('Unsupported environmental activity status.');
 const places=input.locationIds.map(id=>world.getEntity(id));
 if(places.some(p=>!p||p.kind!=='place'||p.reviewStatus!=='accepted'))throw new Error('Every activity location must be an accepted place entity.');
 if(input.responsibleOrganizationId){const org=world.getEntity(input.responsibleOrganizationId);if(!org||org.kind!=='organization'||org.reviewStatus!=='accepted')throw new Error('Responsible organization must be an accepted organization entity.');}
 for(const o of input.observations??[])if(!o.id.trim()||!o.description.trim())throw new Error('Environmental observations require an ID and description.');
 const review=input.reviewStatus??'candidate';
 const entity=world.registerEntity({id:input.id,kind:'situation',name:input.name,description:input.description,parentIds:[...new Set(input.locationIds)],tags:[TAG],source:input.source,confidence:input.confidence??1,reviewStatus:review});
 const write=(suffix:string,predicate:string,object:string)=>{const f={id:'environment:'+safe(input.id)+':'+suffix,subjectId:input.id,predicate,object,kind:'situation' as const,validFrom:input.validFrom,source:input.source,assertion:input.assertion??'canon',confidence:input.confidence??1,reviewStatus:review};if(input.status==='planned')world.planFact(f);else world.addFact(f);};
 write('status',STATUS,input.status);
 for(const o of input.observations??[]){const channels=[...new Set(o.channels?.length?o.channels:['on_site'])].sort();write('observation:'+safe(o.id),OBS,JSON.stringify({id:o.id,modality:o.modality,description:o.description.trim(),channels}));}
 if(input.responsibleOrganizationId)write('responsible-organization','environmental.responsibleOrganizationId',input.responsibleOrganizationId);
 return entity;
}
export function isEnvironmentalActivityEntity(e:WorldEntity):boolean{return e.kind==='situation'&&e.tags.includes(TAG);}
function facts(world:TemporalWorldStateEngine,id:string,asOf?:number):WorldFact[]{return world.query({subjectId:id,asOf}).filter(f=>(f.reviewStatus??'accepted')==='accepted');}
/** Renders only accepted, active, time-valid activities at exact scene locations. */
export function renderEnvironmentalGroundingContext(world:TemporalWorldStateEngine,options:EnvironmentalGroundingOptions={}):string {
 const mentioned=world.findEntityMentions(options.queryText??'').filter(e=>e.kind==='place');
 const explicit=(options.locationIds??[]).map(id=>world.getEntity(id)).filter((e):e is WorldEntity=>Boolean(e&&e.kind==='place'&&e.reviewStatus==='accepted'));
 const places=[...new Map([...explicit,...mentioned].map(e=>[e.id,e])).values()];if(!places.length)return '';
 const ids=new Set(places.map(p=>p.id));
 const activities=world.listEntities({reviewStatus:'accepted'}).filter(isEnvironmentalActivityEntity).filter(a=>a.parentIds.some(id=>ids.has(id))).map(activity=>{
  const fs=facts(world,activity.id,options.asOf);
  return {activity,status:fs.find(f=>f.predicate===STATUS)?.object,observations:fs.filter(f=>f.predicate===OBS).map(parseObservation).filter((o):o is EnvironmentalObservation&{channels:EnvironmentalChannel[]}=>Boolean(o)),responsible:fs.find(f=>f.predicate==='environmental.responsibleOrganizationId')?.object};
 }).filter(a=>a.status==='active').slice(0,Math.max(1,options.maxActivities??12));
 const lines=['ENVIRONMENTAL GROUNDING (scene-local, time-valid, source-backed):','Place operations and parcel-level activities are independent. An operational city can contain a separate active expansion zone; an active project in one zone does not make the entire city a construction site.'];
 for(const p of places)lines.push('SCENE LOCATION: '+p.name+' [id='+p.id+']');
 if(!activities.length){lines.push('NO CONFIRMED ACTIVE ENVIRONMENTAL ACTIVITY is registered at these exact locations for this fictional time.','Do not invent specific construction, machinery, maintenance, crowd, or industrial sounds as factual background. Neutral ordinary ambience is allowed if it asserts no unsupported cause.','A sound is an observation, not proof of its cause.');return lines.join('\n');}
 for(const item of activities){const names=item.activity.parentIds.map(id=>world.getEntity(id)).filter(Boolean).map(p=>p!.name);
  lines.push('ACTIVE ACTIVITY: '+item.activity.name+' [id='+item.activity.id+'; location='+names.join(', ')+'; source='+item.activity.source+']');
  if(item.activity.description)lines.push('  DETAILS: '+item.activity.description);if(item.responsible)lines.push('  RESPONSIBLE ORGANIZATION ID: '+item.responsible);
  if(!item.observations.length)lines.push('  OBSERVABLE EFFECTS: none registered; do not invent a specific sound or visual effect.');
  for(const o of item.observations){lines.push('  '+o.modality.toUpperCase()+' [channels='+(o.channels.join(',')||'none')+']: '+o.description);if(o.modality==='sound'&&!o.channels.includes('phone_audible'))lines.push('  PHONE RULE: this sound is not established as audible to a remote caller.');}
 }
 lines.push('NARRATION RULES: Use only listed effects through listed channels. On-site perception does not imply remote phone audibility. Missing activity/source/channel means unknown, not permission to invent. New developments may be proposed, but must not silently become pre-existing canon.');
 return lines.join('\n');
}
export function authorizeEnvironmentalObservation(world:TemporalWorldStateEngine,input:{activityId:string;observationId:string;locationId:string;channel:EnvironmentalChannel;asOf?:number}):boolean {
 const a=world.getEntity(input.activityId);if(!a||a.reviewStatus!=='accepted'||!isEnvironmentalActivityEntity(a)||!a.parentIds.includes(input.locationId))return false;
 const fs=facts(world,a.id,input.asOf);if(!fs.some(f=>f.predicate===STATUS&&f.object==='active'))return false;
 return fs.filter(f=>f.predicate===OBS).map(parseObservation).some(o=>o?.id===input.observationId&&o.channels.includes(input.channel));
}
