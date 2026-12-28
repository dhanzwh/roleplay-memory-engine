/** v3.2 Temporal Intelligence + World State Engine. */ // Identifies the module and its responsibility.

export type WorldFactKind = 'identity' | 'relationship' | 'employment' | 'ownership' | 'residence' | 'location' | 'attribute' | 'project' | 'organization' | 'place' | 'scene' | 'situation' | 'character' | 'asset' | 'lifecycle' | 'custom';
export type WorldEntityKind = 'character' | 'organization' | 'project' | 'place' | 'scene' | 'situation' | 'asset' | 'event' | 'other';
export type WorldReviewStatus = 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'archived';
export interface WorldAgeAnchor { years: number; asOfDate: string; birthdayMonthDay?: string; }
export interface WorldEntity { id: string; kind: WorldEntityKind; name: string; aliases: string[]; description?: string; parentIds: string[]; tags: string[]; source: string; confidence: number; reviewStatus: WorldReviewStatus; createdAt: number; birthDate?: string; ageAnchor?: WorldAgeAnchor; }
export interface WorldEntityInput extends Omit<WorldEntity, 'aliases' | 'parentIds' | 'tags' | 'confidence' | 'reviewStatus' | 'createdAt'> { aliases?: string[]; parentIds?: string[]; tags?: string[]; confidence?: number; reviewStatus?: WorldReviewStatus; createdAt?: number; } // Categorizes the domain represented by a fact.
export type WorldFactStatus = 'planned' | 'active' | 'superseded' | 'cancelled' | 'disputed'; // Separates intentions, current facts, history, and uncertainty.
export type WorldAssertion = 'canon' | 'observed' | 'told' | 'documented' | 'rumor' | 'inference'; // Records how a fact entered the world model.
export type WorldEventKind = 'fact-created' | 'plan-activated' | 'fact-superseded' | 'plan-cancelled' | 'fact-disputed' | 'fact-corrected'; // Describes auditable world-state changes.

export interface WorldFact { // Defines one time-bounded statement about an entity.
  id: string; // Supplies a stable identifier for this fact.
  subjectId: string; // Identifies the person, asset, organization, or place the fact concerns.
  predicate: string; // Names the property or relation, such as OWNS, WORKS_AT, or LIVES_AT.
  object: string; // Stores the related entity ID or scalar value without forcing a schema-specific type.
  kind: WorldFactKind; // Classifies the fact for retrieval and prompt formatting.
  status: WorldFactStatus; // States whether the fact is planned, current, historical, cancelled, or disputed.
  validFrom: number; // Stores when the fact became true in the fictional world's timeline.
  validTo?: number; // Stores when the fact stopped being true, if it has ended.
  recordedAt: number; // Stores when the engine learned or recorded the fact.
  source: string; // Identifies the lore, user message, event, or document supporting the fact.
  assertion: WorldAssertion; // Distinguishes canon from observation, testimony, rumor, and inference.
  confidence: number; // Stores source confidence from zero to one without treating it as certainty.
  replacesFactId?: string; // Links a new fact to the older fact it explicitly replaces.
  note?: string;
  reviewStatus?: WorldReviewStatus;
}

export interface WorldFactInput { // Defines the input required to create a fact or plan.
  id: string; // Supplies a stable fact identifier.
  subjectId: string; // Identifies the entity whose state or relation is described.
  predicate: string; // Names the state field or relation being asserted.
  object: string; // Supplies the new value or related entity identifier.
  kind: WorldFactKind; // Categorizes the fact.
  validFrom?: number; // Optionally sets fictional-world start time, defaulting to the recording time.
  recordedAt?: number; // Optionally sets real recording time, defaulting to the current clock.
  source: string; // Requires provenance so unsupported facts cannot silently enter canon.
  assertion?: WorldAssertion; // Optionally classifies the evidence, defaulting to a direct canon assertion.
  confidence?: number; // Optionally sets evidence confidence, defaulting to full confidence.
  note?: string;
  reviewStatus?: WorldReviewStatus;
}

export interface WorldFactChange { // Captures one reversible fact mutation inside an event.
  factId: string; // Identifies the fact affected by the event.
  before?: WorldFact; // Stores the fact state before the mutation, or absence for creation.
  after?: WorldFact; // Stores the fact state after the mutation, or absence for deletion.
}

export interface WorldStateEvent { // Records a single auditable mutation in chronological order.
  id: string; // Supplies a unique event identifier.
  kind: WorldEventKind; // Identifies the type of world-state operation.
  timestamp: number; // Stores when the mutation was recorded.
  source: string; // Records why the mutation occurred.
  changes: WorldFactChange[]; // Stores reversible before-and-after values for affected facts.
  rewound: boolean; // Marks whether this event is excluded from the reconstructed state.
}

export interface LegacyTemporalWorldSnapshot { version: 1; facts: WorldFact[]; events: WorldStateEvent[]; revision: number; }
export interface TemporalWorldSnapshot { version: 2; entities: WorldEntity[]; facts: WorldFact[]; events: WorldStateEvent[]; revision: number; }

export interface WorldQuery { // Defines filters for current, historical, or evidence-specific retrieval.
  subjectId?: string; // Optionally limits results to one entity.
  predicate?: string; // Optionally limits results to one property or relation.
  kind?: WorldFactKind; // Optionally limits results to one fact category.
  asOf?: number; // Optionally requests facts valid at a historical point in world time.
  includePlanned?: boolean; // Optionally includes future intentions without treating them as current truth.
  includeDisputed?: boolean;
  includeCandidates?: boolean;
  minConfidence?: number;
}

function cloneFact(fact: WorldFact): WorldFact { // Returns a defensive copy so callers cannot mutate engine state.
  return { ...fact }; // Copies every scalar field in the fact record.
}

function cloneEvent(event: WorldStateEvent): WorldStateEvent { // Returns a defensive copy of an event and its changes.
  return { ...event, changes: event.changes.map(change => ({ factId: change.factId, before: change.before ? cloneFact(change.before) : undefined, after: change.after ? cloneFact(change.after) : undefined })) }; // Copies nested fact snapshots as well as the event shell.
}

function validateTimestamp(value: number, label: string): void { // Rejects invalid temporal values before they corrupt the timeline.
  if (!Number.isFinite(value)) throw new Error(`${label} must be a finite timestamp`); // Requires a usable numeric timestamp.
}

function validateFactInput(input: WorldFactInput): void { // Enforces minimum provenance and confidence requirements.
  if (!input.id.trim() || !input.subjectId.trim() || !input.predicate.trim() || !input.object.trim() || !input.source.trim()) throw new Error('Fact id, subject, predicate, object, and source are required'); // Prevents anonymous or unsupported facts.
  if (input.confidence !== undefined && (input.confidence < 0 || input.confidence > 1)) throw new Error('Confidence must be between zero and one'); // Keeps confidence within its defined scale.
  if (input.validFrom !== undefined) validateTimestamp(input.validFrom, 'validFrom'); // Validates the fictional-world start time.
  if (input.recordedAt !== undefined) validateTimestamp(input.recordedAt, 'recordedAt'); // Validates the recording timestamp.
}

export class TemporalWorldStateEngine {
  private facts = new Map<string, WorldFact>();
  private entities = new Map<string, WorldEntity>();
  private events = new Map<string, WorldStateEvent>();
  private revision = 0;
  private readonly baselineFacts = new Map<string, WorldFact>();

  constructor(initialFacts: WorldFact[] = []) { // Creates an engine from optional existing canon facts.
    for (const fact of initialFacts) { // Iterates through all supplied baseline facts.
      if (this.facts.has(fact.id)) throw new Error(`Duplicate baseline fact: ${fact.id}`); // Rejects duplicate stable identifiers.
      this.facts.set(fact.id, cloneFact(fact)); // Adds a defensive copy to the current state.
      this.baselineFacts.set(fact.id, cloneFact(fact)); // Preserves the same fact as the immutable replay baseline.
    } // Ends baseline initialization.
  } // Ends the constructor.

  getRevision(): number { // Exposes the current revision for cache and integration checks.
    return this.revision; // Returns the monotonically increasing revision counter.
  } // Ends getRevision.

  registerEntity(input: WorldEntityInput): WorldEntity {
    if (!input.id.trim() || !input.name.trim() || !input.source.trim()) throw new Error('World entities require stable ID, name, and source provenance.');
    if (this.entities.has(input.id)) throw new Error('World entity already exists: ' + input.id);
    const confidence=input.confidence ?? 1;
    if (!Number.isFinite(confidence) || confidence<0 || confidence>1) throw new Error('Entity confidence must be between zero and one.');
    if (input.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) throw new Error('birthDate must use YYYY-MM-DD.');
    if (input.ageAnchor && (!Number.isInteger(input.ageAnchor.years) || input.ageAnchor.years<0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.ageAnchor.asOfDate))) throw new Error('Age anchors require a non-negative whole age and YYYY-MM-DD asOfDate.');
    const entity: WorldEntity = { ...input, aliases:[...(input.aliases ?? [])], parentIds:[...(input.parentIds ?? [])], tags:[...(input.tags ?? [])], confidence, reviewStatus:input.reviewStatus ?? 'candidate', createdAt:input.createdAt ?? Date.now(), ageAnchor:input.ageAnchor ? { ...input.ageAnchor } : undefined };
    this.entities.set(entity.id,entity); this.revision++;
    return this.getEntity(entity.id)!;
  }

  hasEntity(entityId: string): boolean {
    return this.entities.has(entityId);
  }

  getEntity(entityId: string): WorldEntity | undefined {
    const entity=this.entities.get(entityId);
    return entity ? { ...entity, aliases:[...entity.aliases], parentIds:[...entity.parentIds], tags:[...entity.tags], ageAnchor:entity.ageAnchor ? {...entity.ageAnchor} : undefined } : undefined;
  }

  listEntities(options: { kind?: WorldEntityKind; reviewStatus?: WorldReviewStatus } = {}): WorldEntity[] {
    return [...this.entities.values()].filter(entity => (!options.kind || entity.kind===options.kind) && (!options.reviewStatus || entity.reviewStatus===options.reviewStatus))
      .map(entity => ({ ...entity, aliases:[...entity.aliases], parentIds:[...entity.parentIds], tags:[...entity.tags], ageAnchor:entity.ageAnchor ? {...entity.ageAnchor} : undefined }))
      .sort((a,b)=>a.name.localeCompare(b.name));
  }

  reviewEntity(entityId: string, reviewStatus: WorldReviewStatus): WorldEntity {
    const entity=this.entities.get(entityId);
    if (!entity) throw new Error('Unknown world entity: ' + entityId);
    entity.reviewStatus=reviewStatus; this.revision++;
    return this.getEntity(entityId)!;
  }

  private findEntityMentionsIn(text: string, candidates: WorldEntity[]): WorldEntity[] {
    const normalize=(value:string)=>' '+value.normalize('NFKC').toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
    const haystack=normalize(text);
    return candidates.filter(entity => [entity.name,...entity.aliases].some(alias => {
      const phrase=normalize(alias).trim();
      return phrase.length>1 && haystack.includes(' '+phrase+' ');
    }));
  }

  findEntityMentions(text: string): WorldEntity[] {
    return this.findEntityMentionsIn(text,this.listEntities({reviewStatus:'accepted'}));
  }

  getFact(factId: string): WorldFact | undefined { // Retrieves one fact without exposing mutable internal state.
    const fact = this.facts.get(factId); // Looks up the requested fact by stable identifier.
    return fact ? cloneFact(fact) : undefined; // Returns a copy when found, otherwise undefined.
  } // Ends getFact.

  getEvent(eventId: string): WorldStateEvent | undefined { // Retrieves one audit event without exposing internal arrays.
    const event = this.events.get(eventId); // Looks up the requested event.
    return event ? cloneEvent(event) : undefined; // Returns a defensive copy when found.
  } // Ends getEvent.

  proposeFact(input: WorldFactInput, eventId = 'world:candidate:' + input.id): WorldFact {
    return this.addFact({ ...input, reviewStatus:'candidate', assertion:input.assertion ?? 'inference' }, eventId);
  }

  reviewFact(factId: string, reviewStatus: WorldReviewStatus, eventId: string, source: string, timestamp = Date.now()): WorldFact {
    const fact=this.requireFact(factId);
    const next: WorldFact = { ...fact, reviewStatus, status:reviewStatus === 'disputed' ? 'disputed' : fact.status === 'disputed' ? 'active' : fact.status, source, recordedAt:timestamp };
    this.commit(eventId, reviewStatus === 'disputed' ? 'fact-disputed' : 'fact-corrected', source, [{factId,before:fact,after:next}], timestamp);
    return cloneFact(next);
  }

  addFact(input: WorldFactInput, eventId = `world:create:${input.id}`): WorldFact { // Adds a fact that is already true in the fictional timeline.
    validateFactInput(input); // Validates identifiers, provenance, timestamps, and confidence.
    if (this.facts.has(input.id)) throw new Error(`World fact already exists: ${input.id}`); // Prevents accidental duplicate fact creation.
    const recordedAt = input.recordedAt ?? Date.now(); // Uses supplied recording time or the current clock.
    const validFrom = input.validFrom ?? recordedAt; // Uses supplied world-time start or assumes it starts when recorded.
    const fact: WorldFact = { id: input.id, subjectId: input.subjectId, predicate: input.predicate, object: input.object, kind: input.kind, status: 'active', validFrom, recordedAt, source: input.source, assertion: input.assertion ?? 'canon', confidence: input.confidence ?? 1, note: input.note, reviewStatus:input.reviewStatus ?? 'accepted' }; // Creates an active fact with explicit provenance and temporal boundaries.
    this.commit(eventId, 'fact-created', input.source, [{ factId: fact.id, after: fact }], recordedAt); // Commits the new fact as a reversible event.
    return cloneFact(fact); // Returns a copy of the created fact.
  } // Ends addFact.

  planFact(input: WorldFactInput, eventId = `world:plan:${input.id}`): WorldFact { // Records a future intention without changing current world truth.
    validateFactInput(input); // Validates the proposed future fact before recording it.
    if (this.facts.has(input.id)) throw new Error(`World fact already exists: ${input.id}`); // Prevents a plan from overwriting an existing fact.
    const recordedAt = input.recordedAt ?? Date.now(); // Records when the plan entered the system.
    const fact: WorldFact = { id: input.id, subjectId: input.subjectId, predicate: input.predicate, object: input.object, kind: input.kind, status: 'planned', validFrom: input.validFrom ?? recordedAt, recordedAt, source: input.source, assertion: input.assertion ?? 'inference', confidence: input.confidence ?? 1, note: input.note, reviewStatus:input.reviewStatus ?? 'accepted' }; // Creates a planned fact that is explicitly not current truth.
    this.commit(eventId, 'fact-created', input.source, [{ factId: fact.id, after: fact }], recordedAt); // Commits the intention without activating it.
    return cloneFact(fact); // Returns the planned fact for display or confirmation.
  } // Ends planFact.

  activatePlan(factId: string, eventId: string, options: { activatedAt?: number; supersedeFactIds?: string[]; source: string }): WorldFact { // Converts a pending intention into a completed world fact.
    const planned = this.requireFact(factId); // Requires the plan to exist before activation.
    if (planned.status !== 'planned') throw new Error(`Fact is not a pending plan: ${factId}`); // Prevents reactivating cancelled or completed plans.
    const activatedAt = options.activatedAt ?? Date.now(); // Uses explicit completion time or the current clock.
    validateTimestamp(activatedAt, 'activatedAt'); // Validates the completion timestamp.
    const changes: WorldFactChange[] = []; // Collects every affected fact for atomic replay and rollback.
    for (const oldId of options.supersedeFactIds ?? []) { // Iterates only over old facts the caller explicitly intends to replace.
      const oldFact = this.requireFact(oldId); // Requires each replaced fact to exist.
      if (oldFact.status !== 'active') throw new Error(`Only an active fact can be superseded: ${oldId}`); // Prevents replacement of plans or already historical facts.
      const superseded: WorldFact = { ...oldFact, status: 'superseded', validTo: activatedAt }; // Ends the old fact at the exact activation time.
      changes.push({ factId: oldId, before: oldFact, after: superseded }); // Adds the old fact transition to the same atomic event.
    } // Ends explicit supersession processing.
    const active: WorldFact = { ...planned, status: 'active', validFrom: activatedAt, recordedAt: options.activatedAt ?? Date.now(), source: options.source }; // Converts the plan to an active fact at completion time.
    changes.push({ factId, before: planned, after: active }); // Adds the plan activation to the atomic event.
    this.commit(eventId, 'plan-activated', options.source, changes, activatedAt); // Applies the activation and replacements as one reversible operation.
    return cloneFact(active); // Returns the newly active fact.
  } // Ends activatePlan.

  supersedeFact(oldFactId: string, replacement: WorldFactInput, eventId: string): WorldFact { // Replaces a current fact while preserving its historical validity interval.
    const oldFact = this.requireFact(oldFactId); // Requires the existing fact that will stop being current.
    if (oldFact.status !== 'active') throw new Error(`Only an active fact can be superseded: ${oldFactId}`); // Avoids changing already historical or planned records.
    validateFactInput(replacement); // Validates the replacement and its provenance.
    if (this.facts.has(replacement.id)) throw new Error(`World fact already exists: ${replacement.id}`); // Prevents duplicate replacement IDs.
    const changedAt = replacement.validFrom ?? replacement.recordedAt ?? Date.now(); // Uses the replacement's start time as the transition point.
    const recordedAt = replacement.recordedAt ?? Date.now(); // Records when the engine learned about the replacement.
    const ended: WorldFact = { ...oldFact, status: 'superseded', validTo: changedAt }; // Preserves the old value as a historical fact.
    const next: WorldFact = { id: replacement.id, subjectId: replacement.subjectId, predicate: replacement.predicate, object: replacement.object, kind: replacement.kind, status: 'active', validFrom: changedAt, recordedAt, source: replacement.source, assertion: replacement.assertion ?? 'canon', confidence: replacement.confidence ?? 1, replacesFactId: oldFactId, note: replacement.note }; // Creates the replacement and links it to the previous fact.
    this.commit(eventId, 'fact-superseded', replacement.source, [{ factId: oldFactId, before: oldFact, after: ended }, { factId: next.id, after: next }], recordedAt); // Commits both changes together so the timeline cannot be half-updated.
    return cloneFact(next); // Returns the new current fact.
  } // Ends supersedeFact.

  cancelPlan(factId: string, eventId: string, source: string, timestamp = Date.now()): boolean { // Cancels an intention that never became reality.
    const fact = this.facts.get(factId); // Looks up the requested plan.
    if (!fact || fact.status !== 'planned') return false; // Returns false when no pending plan exists.
    const cancelled: WorldFact = { ...fact, status: 'cancelled', recordedAt: timestamp, source }; // Marks the plan cancelled while preserving its original proposed start time.
    this.commit(eventId, 'plan-cancelled', source, [{ factId, before: fact, after: cancelled }], timestamp); // Records the cancellation as a reversible event.
    return true; // Confirms that the plan was cancelled.
  } // Ends cancelPlan.

  disputeFact(factId: string, eventId: string, source: string, note: string, timestamp = Date.now()): WorldFact { // Marks a claim as disputed without silently deleting it.
    const fact = this.requireFact(factId); // Requires the disputed claim to exist.
    const disputed: WorldFact = { ...fact, status: 'disputed', source, note, recordedAt: timestamp }; // Retains the original statement while marking its reliability as contested.
    this.commit(eventId, 'fact-disputed', source, [{ factId, before: fact, after: disputed }], timestamp); // Stores the dispute as an auditable mutation.
    return cloneFact(disputed); // Returns the disputed version for review.
  } // Ends disputeFact.

  query(query: WorldQuery = {}): WorldFact[] { // Retrieves facts by entity, relation, category, time, and evidence constraints.
    const at = query.asOf; // Stores the optional historical point requested by the caller.
    return [...this.facts.values()].filter(fact => { // Filters the reconstructed world facts without mutating them.
      if (query.subjectId && fact.subjectId !== query.subjectId) return false; // Excludes facts belonging to another subject.
      if (query.predicate && fact.predicate !== query.predicate) return false; // Excludes unrelated predicates.
      if (query.kind && fact.kind !== query.kind) return false; // Excludes facts outside the requested category.
      if (fact.confidence < (query.minConfidence ?? 0)) return false; // Applies the caller's minimum evidence threshold.
      if (fact.status === 'cancelled') return false; // Never treats a cancelled plan as a real event.
      if (fact.status === 'planned') return Boolean(query.includePlanned) && (at === undefined || fact.validFrom >= at); // Includes plans only when explicitly requested.
      if ((fact.status === 'disputed' || fact.reviewStatus === 'disputed') && !query.includeDisputed) return false;
      if (['candidate','rejected','archived'].includes(fact.reviewStatus ?? 'accepted') && !query.includeCandidates) return false;
      if (at !== undefined && (fact.validFrom > at || (fact.validTo !== undefined && at >= fact.validTo))) return false; // Enforces the fact's valid-time interval for historical queries.
      if (at === undefined && fact.status !== 'active' && fact.status !== 'disputed') return false; // Returns only current facts by default.
      return true; // Keeps facts that pass every requested constraint.
    }).sort((a, b) => a.subjectId.localeCompare(b.subjectId) || a.predicate.localeCompare(b.predicate) || a.validFrom - b.validFrom).map(cloneFact); // Sorts deterministically and returns defensive copies.
  } // Ends query.

  history(subjectId?: string, predicate?: string): WorldFact[] { // Returns superseded facts and current facts as a chronological timeline.
    return [...this.facts.values()].filter(fact => (!subjectId || fact.subjectId === subjectId) && (!predicate || fact.predicate === predicate) && fact.status !== 'cancelled' && fact.status !== 'planned').sort((a, b) => a.validFrom - b.validFrom).map(cloneFact); // Filters optional keys, excludes unrealized plans, and orders by world time.
  } // Ends history.

  renderEvolutionContext(options: { asOf?: number; asOfDate?: string; entityIds?: string[]; queryText?: string; includePlanned?: boolean; maxEntities?: number } = {}): string {
    const acceptedEntities=this.listEntities({reviewStatus:'accepted'});
    const mentioned=this.findEntityMentionsIn(options.queryText ?? '',acceptedEntities).map(entity=>entity.id);
    const selectedIds=new Set([...(options.entityIds ?? []),...mentioned]);
    const activeLongLived=acceptedEntities.filter(entity=>entity.kind==='project' || entity.kind==='situation').slice(0,8).map(entity=>entity.id);
    for (const id of activeLongLived) selectedIds.add(id);
    const entities=acceptedEntities.filter(entity=>selectedIds.has(entity.id)).slice(0,Math.max(1,options.maxEntities ?? 16));
    const entityIds=new Set(entities.map(entity=>entity.id));
    const facts=this.query({asOf:options.asOf,includePlanned:options.includePlanned}).filter(fact=>entityIds.has(fact.subjectId));
    const factsByEntity=new Map<string,{active:WorldFact[];planned:WorldFact[]}>();
    for(const fact of facts){
      if((fact.reviewStatus ?? 'accepted')!=='accepted' || (fact.status!=='active' && fact.status!=='planned')) continue;
      let group=factsByEntity.get(fact.subjectId);
      if(!group){group={active:[],planned:[]};factsByEntity.set(fact.subjectId,group);}
      (fact.status==='active' ? group.active : group.planned).push(fact);
    }
    const lines=['WORLD EVOLUTION STATE (time-scoped; accepted facts only; planned changes are explicitly marked):'];
    for (const entity of entities) {
      lines.push('ENTITY: '+entity.name+' [id='+entity.id+'; kind='+entity.kind+'; source='+entity.source+']');
      if (entity.description) lines.push('  DESCRIPTION: '+entity.description);
      if (entity.kind==='character' && options.asOfDate) {
        const age=this.deriveAge(entity,options.asOfDate);
        if (age) lines.push('  AGE: '+age);
      }
      const groupedFacts=factsByEntity.get(entity.id);
      for (const fact of groupedFacts?.active ?? []) {
        lines.push('  CURRENT '+fact.predicate+': '+fact.object+' [validFrom='+fact.validFrom+'; assertion='+fact.assertion+'; source='+fact.source+'; confidence='+fact.confidence+']');
      }
      for (const fact of groupedFacts?.planned ?? []) {
        lines.push('  PLANNED '+fact.predicate+': '+fact.object+' [plannedFor='+fact.validFrom+'; source='+fact.source+'; NOT YET TRUE]');
      }
    }
    if (!entities.length) return '';
    lines.push('RULES: Advance a project, place, organization, situation, or scene only when an explicit event or accepted source supports the transition. Time passing alone does not complete construction, move a project phase, or change a location. Keep planned states separate from completed/current states. Never invent a birth date; when only an age anchor is recorded, preserve its uncertainty.');
    return lines.join('\n');
  }

  private deriveAge(entity: WorldEntity, asOfDate: string): string | undefined {
    const birthDate=entity.birthDate ?? this.query({subjectId:entity.id,predicate:'BIRTH_DATE'}).find(fact=>/^\d{4}-\d{2}-\d{2}$/.test(fact.object))?.object;
    if (birthDate) {
      const birth=new Date(birthDate+'T00:00:00Z'), current=new Date(asOfDate+'T00:00:00Z');
      if (!Number.isFinite(birth.getTime()) || !Number.isFinite(current.getTime()) || current < birth) return undefined;
      let years=current.getUTCFullYear()-birth.getUTCFullYear();
      if (current.getUTCMonth()<birth.getUTCMonth() || (current.getUTCMonth()===birth.getUTCMonth() && current.getUTCDate()<birth.getUTCDate())) years--;
      return years+' years (derived from recorded birth date '+birthDate+')';
    }
    if (entity.ageAnchor) {
      const anchor=new Date(entity.ageAnchor.asOfDate+'T00:00:00Z'), current=new Date(asOfDate+'T00:00:00Z');
      if (!Number.isFinite(anchor.getTime()) || !Number.isFinite(current.getTime()) || current < anchor) return 'age anchor: '+entity.ageAnchor.years+' years on '+entity.ageAnchor.asOfDate+'; active story date precedes or cannot be compared to the anchor';
      if (!entity.ageAnchor.birthdayMonthDay) return 'age last explicitly recorded as '+entity.ageAnchor.years+' on '+entity.ageAnchor.asOfDate+'; exact current age is unknown without a birth date or birthday';
      let years=entity.ageAnchor.years + current.getUTCFullYear()-anchor.getUTCFullYear();
      if (asOfDate.slice(5)<entity.ageAnchor.birthdayMonthDay) years--;
      if (entity.ageAnchor.asOfDate.slice(5)<entity.ageAnchor.birthdayMonthDay) years++;
      return years+' years (derived from age anchor dated '+entity.ageAnchor.asOfDate+')';
    }
    return undefined;
  }

  renderCurrentState(subjectIds?: string[]): string { // Produces compact prompt context containing only current facts.
    const allowed = subjectIds ? new Set(subjectIds) : undefined; // Builds an optional entity allowlist for perspective-safe injection.
    const facts = this.query().filter(fact => !allowed || allowed.has(fact.subjectId)); // Retrieves current facts only for permitted subjects.
    if (!facts.length) return 'WORLD STATE: No current structured facts are available.'; // Avoids inventing state when the database has no matching facts.
    return ['CURRENT WORLD STATE (active facts only; plans and historical facts are excluded):', ...facts.map(fact => `- ${fact.subjectId} ${fact.predicate} ${fact.object} [${fact.kind}; source=${fact.source}; confidence=${fact.confidence}]`)].join('\n'); // Formats provenance and confidence alongside each current fact.
  } // Ends renderCurrentState.

  rollbackEvent(eventId: string): boolean { // Rewinds one mutation and reconstructs the world from baseline plus remaining events.
    const event = this.events.get(eventId); // Looks up the event selected for rollback.
    if (!event || event.rewound) return false; // Rejects unknown events and events already rewound.
    event.rewound = true; // Excludes this event from the next deterministic replay.
    this.rebuild(); // Reconstructs every fact from the baseline and all non-rewound changes.
    return true; // Confirms that the event was rewound.
  } // Ends rollbackEvent.

  toJSON(): TemporalWorldSnapshot { // Serializes facts, event history, and revision for campaign persistence.
    return { version:2, entities:this.listEntities(), facts:[...this.facts.values()].map(cloneFact), events:[...this.events.values()].map(cloneEvent), revision:this.revision };
  } // Ends toJSON.

  static fromJSON(snapshot: TemporalWorldSnapshot | LegacyTemporalWorldSnapshot): TemporalWorldStateEngine {
    if (snapshot.version !== 1 && snapshot.version !== 2) throw new Error('Unsupported temporal world snapshot version: ' + (snapshot as any).version);
    const engine = new TemporalWorldStateEngine();
    for (const event of snapshot.events) engine.events.set(event.id, cloneEvent(event));
    for (const fact of snapshot.facts) engine.facts.set(fact.id, cloneFact(fact));
    if (snapshot.version === 2) for (const entity of snapshot.entities ?? []) engine.entities.set(entity.id, { ...entity, aliases:[...entity.aliases], parentIds:[...entity.parentIds], tags:[...entity.tags], ageAnchor:entity.ageAnchor ? {...entity.ageAnchor} : undefined });
    const baseline=new Map([...engine.facts.entries()].map(([id,fact])=>[id,cloneFact(fact)]));
    const activeEvents=[...engine.events.values()].filter(event=>!event.rewound).sort((a,b)=>b.timestamp-a.timestamp || b.id.localeCompare(a.id));
    for (const event of activeEvents) for (const change of [...event.changes].reverse()) {
      if (change.before) baseline.set(change.factId,cloneFact(change.before)); else baseline.delete(change.factId);
    }
    for (const [id,fact] of baseline) engine.baselineFacts.set(id,cloneFact(fact));
    engine.revision=snapshot.revision;
    return engine;
  }

  private requireFact(factId: string): WorldFact { // Centralizes required-fact lookup and its error behavior.
    const fact = this.facts.get(factId); // Reads the requested fact from the current state.
    if (!fact) throw new Error(`Unknown world fact: ${factId}`); // Fails explicitly when an operation references a missing fact.
    return fact; // Returns the existing fact to the caller.
  } // Ends requireFact.

  private commit(eventId: string, kind: WorldEventKind, source: string, changes: WorldFactChange[], timestamp: number): void { // Applies a group of fact changes atomically and records their provenance.
    if (this.events.has(eventId)) throw new Error(`World event already exists: ${eventId}`); // Prevents duplicate event IDs from being applied twice.
    validateTimestamp(timestamp, 'event timestamp'); // Validates event chronology before committing.
    for (const change of changes) { // Validates each before-and-after mutation before changing state.
      const current = this.facts.get(change.factId); // Reads the fact currently stored under the affected ID.
      if (change.before && (!current || current.id !== change.before.id)) throw new Error(`World fact changed during commit: ${change.factId}`); // Prevents stale updates from overwriting newer state.
      if (!change.before && current) throw new Error(`World fact unexpectedly exists: ${change.factId}`); // Prevents a creation event from overwriting an existing fact.
    } // Ends atomic precondition validation.
    for (const change of changes) { // Applies the already validated changes.
      if (change.after) this.facts.set(change.factId, cloneFact(change.after)); // Writes the new fact state when one exists.
      else this.facts.delete(change.factId); // Removes the fact when the event explicitly deletes it.
    } // Ends fact mutation.
    this.events.set(eventId, { id: eventId, kind, timestamp, source, changes: changes.map(change => ({ factId: change.factId, before: change.before ? cloneFact(change.before) : undefined, after: change.after ? cloneFact(change.after) : undefined })), rewound: false }); // Stores the complete reversible event record.
    this.revision++; // Increments revision after a successful atomic commit.
  } // Ends commit.

  private rebuild(): void { // Replays all valid events to restore a deterministic world state after rollback.
    this.facts = new Map([...this.baselineFacts.entries()].map(([id, fact]) => [id, cloneFact(fact)])); // Resets facts to the immutable initial baseline.
    const activeEvents = [...this.events.values()].filter(event => !event.rewound).sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)); // Selects valid events and sorts ties deterministically.
    for (const event of activeEvents) { // Reapplies every event that has not been rewound.
      for (const change of event.changes) { // Replays each fact mutation in the event.
        if (change.after) this.facts.set(change.factId, cloneFact(change.after)); // Restores the event's resulting fact value.
        else this.facts.delete(change.factId); // Reapplies explicit deletion when present.
      } // Ends replay of one event's changes.
    } // Ends event replay.
    this.revision++; // Advances revision to invalidate any cached world-state context.
  } // Ends rebuild.
} // Ends TemporalWorldStateEngine.
