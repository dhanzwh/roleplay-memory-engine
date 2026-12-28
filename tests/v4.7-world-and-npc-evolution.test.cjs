const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');
const { TemporalWorldStateEngine } = require('../dist/temporalWorldState.js');
const { NpcProfileRegistry } = require('../dist/npcProfile.js');
const { SocialRelationshipGraph } = require('../dist/socialRelations.js');
const { RoleplayKnowledgeGraph } = require('../dist/knowledgeGraph.js');

const ts = value => Date.parse(value + 'T00:00:00.000Z');

test('world entities and project phases evolve without erasing prior state', () => {
  const world = new TemporalWorldStateEngine();
  world.registerEntity({ id:'project:medicine-factory', kind:'project', name:'Medicine factory', source:'campaign canon', reviewStatus:'accepted' });
  world.addFact({ id:'fact:factory-phase-foundation', subjectId:'project:medicine-factory', predicate:'PHASE', object:'foundation', kind:'project', validFrom:ts('2026-01-01'), source:'user turn: project has entered foundation phase', assertion:'canon' });
  world.supersedeFact('fact:factory-phase-foundation', {
    id:'fact:factory-phase-structure', subjectId:'project:medicine-factory', predicate:'PHASE', object:'structural works', kind:'project', validFrom:ts('2026-06-01'), source:'user turn: structural works have begun', assertion:'canon'
  }, 'world-event:factory-phase-change');
  assert.equal(world.query({subjectId:'project:medicine-factory',predicate:'PHASE',asOf:ts('2026-03-01')})[0].object,'foundation');
  assert.equal(world.query({subjectId:'project:medicine-factory',predicate:'PHASE'})[0].object,'structural works');
  const snapshot=world.toJSON();
  const restored=TemporalWorldStateEngine.fromJSON(snapshot);
  assert.equal(restored.query({subjectId:'project:medicine-factory',predicate:'PHASE'})[0].object,'structural works');
  assert.equal(restored.rollbackEvent('world-event:factory-phase-change'),true);
  assert.equal(restored.query({subjectId:'project:medicine-factory',predicate:'PHASE'})[0].object,'foundation');
});

test('age derives from an exact birth date and does not use the computer clock', () => {
  const world=new TemporalWorldStateEngine();
  world.registerEntity({id:'character:child',kind:'character',name:'Child',source:'campaign canon',reviewStatus:'accepted',birthDate:'2020-03-15'});
  const before=world.renderEvolutionContext({entityIds:['character:child'],asOfDate:'2026-03-14'});
  const after=world.renderEvolutionContext({entityIds:['character:child'],asOfDate:'2026-03-15'});
  const later=world.renderEvolutionContext({entityIds:['character:child'],asOfDate:'2027-03-15'});
  assert.match(before,/5 years/);
  assert.match(after,/6 years/);
  assert.match(later,/7 years/);
});

test('age anchor without a birthday preserves uncertainty instead of inventing an age', () => {
  const world=new TemporalWorldStateEngine();
  world.registerEntity({id:'character:age-anchor',kind:'character',name:'Age anchored',source:'campaign canon',reviewStatus:'accepted',ageAnchor:{years:6,asOfDate:'2026-12-27'}});
  const rendered=world.renderEvolutionContext({entityIds:['character:age-anchor'],asOfDate:'2027-12-28'});
  assert.match(rendered,/exact current age is unknown/);
});

test('world changes proposed as candidates stay outside accepted evolution context until reviewed', () => {
  const world=new TemporalWorldStateEngine();
  world.registerEntity({id:'place:clinic',kind:'place',name:'Clinic',source:'assistant suggestion',reviewStatus:'candidate'});
  world.addFact({id:'fact:clinic-state',subjectId:'place:clinic',predicate:'STATE',object:'renovated',kind:'place',source:'assistant suggestion',assertion:'inference',reviewStatus:'candidate'});
  assert.equal(world.renderEvolutionContext({queryText:'Clinic'}),'');
  world.reviewEntity('place:clinic','accepted');
  world.reviewFact('fact:clinic-state','accepted','world-review:clinic','user confirmed');
  assert.match(world.renderEvolutionContext({queryText:'Clinic'}),/CURRENT STATE: renovated/);
});

test('approving a disputed world fact restores it to an active accepted fact', () => {
  const world=new TemporalWorldStateEngine();
  world.addFact({id:'fact:truth',subjectId:'place:x',predicate:'STATE',object:'open',kind:'place',source:'user'});
  world.disputeFact('fact:truth','world-dispute:truth','later correction','This was contested');
  world.reviewFact('fact:truth','accepted','world-review:truth','user confirms correction');
  assert.equal(world.query({subjectId:'place:x'})[0].status,'active');
  assert.equal(world.query({subjectId:'place:x'})[0].reviewStatus,'accepted');
});

test('NPC personality evolution is review-gated and evaluated at fictional time', () => {
  const profiles=new NpcProfileRegistry();
  profiles.upsert({characterId:'npc:pilot',displayName:'Rhea',aliases:[],personality:['cautious'],traits:['patient'],values:[],motivations:[],fears:[],habits:[],emotionalTriggers:[],decisionStyle:[],socialBehavior:[],boundaries:[],contradictions:[],relationshipContext:[],sourceRefs:['canon:1'],source:'campaign canon',reviewStatus:'accepted',confidence:1});
  profiles.proposeEvolution({id:'evolution:rhea:trust',characterId:'npc:pilot',field:'personality',operation:'add',values:['more trusting after the rescue'],effectiveFrom:ts('2026-08-01'),source:'episode:rescue',sourceEventIds:['episode:rescue'],confidence:0.9});
  assert.doesNotMatch(profiles.renderForCharacter('npc:pilot',ts('2026-09-01')),/more trusting/);
  profiles.reviewEvolution('evolution:rhea:trust','accepted');
  assert.doesNotMatch(profiles.renderForCharacter('npc:pilot',ts('2026-07-31')),/more trusting/);
  assert.match(profiles.renderForCharacter('npc:pilot',ts('2026-08-01')),/more trusting after the rescue/);
  const restored=NpcProfileRegistry.fromJSON(profiles.toJSON());
  assert.match(restored.renderForCharacter('npc:pilot',ts('2026-09-01')),/more trusting after the rescue/);
});

test('NPC relationships retain ended history and never create inverse edges implicitly', () => {
  const graph=new SocialRelationshipGraph();
  const edge=graph.addRelation({from:'npc:a',relation:'FRIEND_OF',to:'npc:b',source:'episode:friendship',validFrom:ts('2026-01-01')});
  assert.equal(graph.hasRelation('npc:a','FRIEND_OF','npc:b',ts('2026-02-01')),true);
  assert.equal(graph.hasRelation('npc:b','FRIEND_OF','npc:a',ts('2026-02-01')),false);
  graph.endRelation(edge.id,ts('2026-06-01'),'episode:fallout');
  assert.equal(graph.hasRelation('npc:a','FRIEND_OF','npc:b',ts('2026-05-31')),true);
  assert.equal(graph.hasRelation('npc:a','FRIEND_OF','npc:b',ts('2026-06-01')),false);
  assert.equal(graph.history('npc:a','npc:b').length,1);
  assert.equal(SocialRelationshipGraph.fromJSON(graph.toJSON()).history('npc:a','npc:b')[0].status,'ended');
});

test('NPC knowledge reports, rumors and inferences preserve epistemic source', () => {
  const graph=new RoleplayKnowledgeGraph();
  graph.registerCharacter({id:'npc:reporter',name:'Reporter'});
  graph.registerCharacter({id:'npc:recipient',name:'Recipient'});
  graph.registerCharacter({id:'npc:observer',name:'Observer'});
  graph.registerEvent({id:'event:private-meeting',title:'Private meeting',summary:'The board discussed a confidential plan.',time:ts('2026-01-01'),participantIds:['npc:reporter'],visibility:'private'});
  graph.recordWitness('event:private-meeting','npc:reporter');
  assert.throws(()=>graph.recordReport({id:'event:premature-report',reporterId:'npc:reporter',recipientId:'npc:recipient',knowledgeId:'event:event:private-meeting',evidence:'This report is dated before the meeting.',time:ts('2025-12-31')}),/did not know at the time/);
  graph.recordReport({id:'event:report',reporterId:'npc:reporter',recipientId:'npc:recipient',knowledgeId:'event:event:private-meeting',evidence:'Reporter told the recipient about the board meeting.',time:ts('2026-03-01')});
  assert.equal(graph.knows('npc:recipient','event:event:private-meeting',ts('2026-02-01')),false);
  assert.equal(graph.knows('npc:recipient','event:event:private-meeting',ts('2026-03-01')),true);
  graph.recordRumor({id:'event:rumor',recipientId:'npc:observer',claim:'The factory may be delayed.',time:ts('2026-04-01'),confidence:0.2});
  const rumor=graph.toJSON().grants.find(grant=>grant.knowledgeId==='event:event:rumor');
  assert.equal(rumor.epistemicStatus,'rumor');
  assert.match(graph.renderKnowledgeForCharacter('npc:observer',ts('2026-05-01')),/\[rumor;/);
  assert.throws(()=>graph.recordInference({id:'event:bad-inference',characterId:'npc:observer',claim:'The CEO is hiding something.',basedOnKnowledgeIds:['unknown'],evidence:'unsupported'}),/only evidence already known/);
  graph.recordInference({id:'event:inference',characterId:'npc:recipient',claim:'The board may delay the launch.',basedOnKnowledgeIds:['event:event:private-meeting'],evidence:'Reasoned from the private meeting.',time:ts('2026-05-01')});
  assert.match(graph.renderKnowledgeForCharacter('npc:recipient',ts('2026-06-01')),/\[inference;/);
});

test('historical knowledge retrieval blocks future and undated private grants without breaking timeless public facts', () => {
  const graph=new RoleplayKnowledgeGraph();
  graph.registerCharacter({id:'npc:historian',name:'Historian'});
  graph.registerEvent({id:'event:future-announcement',title:'Future announcement',summary:'The factory will open next year.',time:ts('2027-01-01'),visibility:'public'});
  assert.equal(graph.knowsEvent('npc:historian','event:future-announcement',ts('2026-12-31')),false);
  assert.equal(graph.knowsEvent('npc:historian','event:future-announcement',ts('2027-01-01')),true);
  assert.equal(graph.canAccessChunk('npc:historian',{knowledge:{visibility:'public',eventId:'event:future-announcement'}},ts('2026-12-31')),false);
  assert.equal(graph.canAccessChunk('npc:historian',{knowledge:{visibility:'public'}},ts('2026-12-31')),true);

  graph.grant({characterId:'npc:historian',knowledgeId:'legacy:undated-witnessed',basis:'witnessed',evidence:'Legacy grant without a timed event.'});
  assert.equal(graph.knows('npc:historian','legacy:undated-witnessed'),true);
  assert.equal(graph.knows('npc:historian','legacy:undated-witnessed',ts('2026-12-31')),false);
  graph.grant({characterId:'npc:historian',knowledgeId:'manual:timeless-profile',basis:'manual',evidence:'Explicit timeless canon.'});
  assert.equal(graph.knows('npc:historian','manual:timeless-profile',ts('2026-12-31')),true);

  const legacyPrivateChunk={knowledge:{visibility:'private',knownBy:['npc:historian']}};
  assert.equal(graph.canAccessChunk('npc:historian',legacyPrivateChunk),true);
  assert.equal(graph.canAccessChunk('npc:historian',legacyPrivateChunk,ts('2026-12-31')),false);

  graph.registerEvent({id:'event:undated-private',title:'Undated private event',summary:'A private discussion.',participantIds:['npc:historian'],visibility:'private'});
  graph.recordWitness('event:undated-private','npc:historian');
  assert.equal(graph.knowsEvent('npc:historian','event:undated-private'),true);
  assert.equal(graph.knowsEvent('npc:historian','event:undated-private',ts('2026-12-31')),false);
});

test('NPC telling requires a separate timestamped utterance event and becomes known only after the telling', () => {
  const engine=new RoleplayMemoryEngine();
  const graph=engine.knowledge;
  graph.registerCharacter({id:'npc:source',name:'Source'});
  graph.registerCharacter({id:'npc:listener',name:'Listener'});
  graph.registerEvent({id:'event:secret',title:'Secret project meeting',summary:'The factory budget was revised.',time:ts('2026-01-10'),participantIds:['npc:source'],visibility:'private'});
  graph.recordWitness('event:secret','npc:source');
  assert.throws(()=>engine.recordKnowledgeTelling('npc:source','npc:listener','event:secret',[],'A dated telling is required.','event:missing-utterance'),/fictional story timestamp/);
  assert.throws(()=>engine.recordKnowledgeTelling('npc:source','npc:listener','event:secret',[],'Cannot reuse source event as a telling.','event:secret'),/separate conversation/);
  const utterance=engine.recordKnowledgeUtterance({
    id:'event:utterance:secret',
    speakerId:'npc:source',
    text:'I am telling you about the revised factory budget.',
    heardBy:['npc:listener'],
    time:ts('2026-02-10'),
    visibility:'private',
  });
  const prematureUtterance=engine.recordKnowledgeUtterance({
    id:'event:utterance:premature',
    speakerId:'npc:source',
    text:'An impossible earlier telling.',
    heardBy:['npc:listener'],
    time:ts('2026-01-01'),
    visibility:'private',
  });
  assert.throws(()=>engine.recordKnowledgeTelling('npc:source','npc:listener','event:secret',[],'The source did not know it yet.',prematureUtterance.id),/did not know that event/);
  engine.recordKnowledgeTelling('npc:source','npc:listener','event:secret',[],'The source told the listener in this conversation.',utterance.id);
  assert.equal(graph.knowsEvent('npc:listener','event:secret',ts('2026-02-09')),false);
  assert.equal(graph.knowsEvent('npc:listener','event:secret',ts('2026-02-10')),true);
});

test('canonical geographic places are mirrored into temporal world state with the same IDs', () => {
  const engine=new RoleplayMemoryEngine();
  const place=engine.worldState.getEntity('location:region:bali');
  assert.equal(place.kind,'place');
  assert.equal(place.reviewStatus,'accepted');
  engine.geography.registerLocation({id:'location:venue:factory-campus',kind:'venue',canonicalName:'Factory campus',countryId:'country:ID',aliases:[],source:'explicit campaign location'});
  engine.buildContext('Factory campus',{activeWorldEntityIds:['location:venue:factory-campus']});
  assert.equal(engine.worldState.getEntity('location:venue:factory-campus').name,'Factory campus');
});

test('engine v6 snapshots preserve v4.7 sidecars and v4.9 mode state and return world evolution in context', () => {
  const engine=new RoleplayMemoryEngine();
  engine.registerWorldEntity({id:'project:campaign',kind:'project',name:'Campaign project',source:'canon',reviewStatus:'accepted'});
  engine.addWorldFact({id:'fact:campaign-state',subjectId:'project:campaign',predicate:'PHASE',object:'foundation',kind:'project',validFrom:ts('2026-02-01'),source:'canon'});
  const snapshot=engine.toJSON();
  assert.equal(snapshot.version,6);
  const restored=RoleplayMemoryEngine.fromJSON(snapshot);
  const context=restored.buildContext('project phase',{activeWorldEntityIds:['project:campaign'],storyTimeAnchor:{date:'2026-03-01'}});
  assert.match(context.worldEvolutionBlock,/CURRENT PHASE: foundation/);
  assert.match(context.memoryBlock,/WORLD EVOLUTION STATE/);
  const entityIds=restored.toJSON().worldState.entities.map(entity=>entity.id);
  assert.ok(entityIds.includes('project:campaign'));
  assert.ok(entityIds.includes('location:region:bali'));
});

test('world evolution rendering groups facts while preserving accepted state and order', () => {
  const world = new TemporalWorldStateEngine();
  world.registerEntity({ id:'project:clinic', kind:'project', name:'Clinic project', source:'campaign canon', reviewStatus:'accepted' });
  world.registerEntity({ id:'place:campus', kind:'place', name:'Campus', source:'campaign canon', reviewStatus:'accepted' });
  world.addFact({ id:'fact:clinic-phase', subjectId:'project:clinic', predicate:'PHASE', object:'structure', kind:'project', validFrom:ts('2026-01-01'), source:'canon', assertion:'canon' });
  world.planFact({ id:'fact:clinic-opening', subjectId:'project:clinic', predicate:'OPENING', object:'2027-01-01', kind:'project', validFrom:ts('2027-01-01'), source:'plan', assertion:'canon' });
  world.addFact({ id:'fact:campus-status', subjectId:'place:campus', predicate:'STATUS', object:'operational', kind:'place', validFrom:ts('2026-02-01'), source:'canon', assertion:'canon' });
  world.addFact({ id:'fact:clinic-unreviewed', subjectId:'project:clinic', predicate:'OWNER', object:'unconfirmed', kind:'project', validFrom:ts('2026-03-01'), source:'assistant inference', assertion:'inference', reviewStatus:'candidate' });
  const rendered = world.renderEvolutionContext({ entityIds:['project:clinic','place:campus'], asOf:ts('2026-07-01'), includePlanned:true });
  assert.match(rendered,/CURRENT PHASE: structure/);
  assert.match(rendered,/PLANNED OPENING: 2027-01-01/);
  assert.match(rendered,/CURRENT STATUS: operational/);
  assert.doesNotMatch(rendered,/unconfirmed/);
  assert.ok(rendered.indexOf('PLANNED OPENING: 2027-01-01') < rendered.indexOf('CURRENT PHASE: structure'));
});

test('world evolution resolves accepted entity aliases from the shared entity selection', () => {
  const world = new TemporalWorldStateEngine();
  world.registerEntity({ id:'place:medical-campus', kind:'place', name:'Nusantara Medical Campus', aliases:['NMC'], source:'campaign canon', reviewStatus:'accepted' });
  world.addFact({ id:'fact:nmc-status', subjectId:'place:medical-campus', predicate:'STATUS', object:'operational', kind:'place', validFrom:ts('2026-01-01'), source:'campaign canon', assertion:'canon' });
  const rendered = world.renderEvolutionContext({ queryText:'What is happening at NMC?' });
  assert.match(rendered,/Nusantara Medical Campus/);
  assert.match(rendered,/CURRENT STATUS: operational/);
});
