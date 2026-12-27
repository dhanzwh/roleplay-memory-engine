/** v3.5 contradiction detection and explicit fact-reconciliation ledger. */ // Identifies the version and guarantees that claims retain provenance instead of silently overwriting one another.

export type FactScope = 'world' | 'belief' | 'rumor' | 'plan'; // Separates objective world assertions from subjective beliefs, hearsay, and intentions.
export type AssertionType = 'canon' | 'user-correction' | 'observed' | 'reported' | 'dialogue' | 'belief' | 'rumor' | 'inference' | 'plan'; // Records how a claim entered the system.
export type ClaimStatus = 'unverified' | 'confirmed' | 'disputed' | 'superseded' | 'rejected'; // Distinguishes evidence state without deleting older claims.
export type ConflictStatus = 'open' | 'resolved' | 'dismissed'; // Tracks whether a contradiction still needs adjudication.
export type PredicateCardinality = 'single' | 'multiple'; // Says whether a subject can have only one value or several simultaneous values for a predicate.

export interface PredicatePolicy { // Defines which predicates may generate direct contradictions.
  predicate: string; // Stores the normalized predicate name, such as CURRENT_EMPLOYER.
  cardinality: PredicateCardinality; // Marks the predicate single-valued or multi-valued.
  description: string; // Explains the intended meaning of the predicate for maintainers and prompt context.
} // Ends PredicatePolicy.

export interface FactClaim { // Stores one immutable assertion with time, source, and confidence metadata.
  id: string; // Gives the assertion a stable unique identifier.
  subjectId: string; // Identifies the person, asset, organization, or other entity the assertion is about.
  predicate: string; // Identifies the relation or property being asserted.
  object: string; // Preserves the claimed value without rewriting the source wording.
  scope: FactScope; // Separates world state from beliefs, rumors, and plans.
  assertionType: AssertionType; // Describes whether the claim came from canon, observation, dialogue, or another source class.
  source: string; // Records the exact provenance label or source description.
  sourceRef?: string; // Optionally points to a lorebook chunk, message ID, or external record.
  sourceCharacterId?: string; // Optionally identifies the character who made or holds the assertion.
  eventId?: string; // Optionally links the claim to a scene event for audit and future rollback integration.
  validFrom?: number; // Stores the beginning of the story-time interval when the claim is asserted to be true.
  validTo?: number; // Stores the exclusive end of the story-time interval when the claim stopped being true.
  recordedAt: number; // Stores when the engine learned or recorded the claim.
  confidence: number; // Stores source confidence without treating confidence alone as proof.
  status: ClaimStatus; // Stores the current verification state of this claim.
  statusChangedAt?: number; // Records when the verification state last changed without overwriting original record time.
  evidenceRefs: string[]; // Keeps every supporting document, message, or observation reference attached to the claim.
  note?: string; // Preserves optional explanation supplied by the caller or reviewer.
} // Ends FactClaim.

export interface FactClaimInput { // Defines validated fields accepted when a new assertion is registered.
  id: string; // Requires a caller-generated unique assertion ID.
  subjectId: string; // Requires an explicit entity identity instead of a display name guess.
  predicate: string; // Requires an explicit relation or property key.
  object: string; // Requires the exact asserted value.
  scope: FactScope; // Requires the assertion domain so beliefs do not overwrite world truth.
  assertionType: AssertionType; // Requires an explicit evidence or assertion category.
  source: string; // Requires source provenance for every assertion.
  sourceRef?: string; // Accepts an optional precise source pointer.
  sourceCharacterId?: string; // Accepts the character responsible for the assertion when known.
  eventId?: string; // Accepts an optional event link for continuity and audit integrations.
  validFrom?: number; // Accepts an optional story-time beginning for historical comparison.
  validTo?: number; // Accepts an optional exclusive story-time ending for historical comparison.
  recordedAt?: number; // Accepts an optional deterministic record timestamp for tests and replay.
  confidence?: number; // Accepts a source confidence between zero and one.
  initialStatus?: 'unverified' | 'confirmed'; // Allows trusted callers to explicitly seed a confirmed canon claim without automatic source-based promotion.
  evidenceRefs?: string[]; // Accepts zero or more supporting evidence references.
  note?: string; // Accepts an optional explanatory note.
} // Ends FactClaimInput.

export interface FactConflict { // Records a detected contradiction while retaining every involved assertion.
  id: string; // Stores a stable identifier for this claim-pair conflict.
  subjectId: string; // Identifies the entity whose property is contested.
  predicate: string; // Identifies the single-valued property that conflicts.
  scope: FactScope; // Keeps the conflict inside one assertion domain.
  sourceCharacterId?: string; // Separates conflicts between distinct character minds when the scope is belief.
  claimIds: string[]; // Lists the conflicting claim IDs without copying or deleting their content.
  status: ConflictStatus; // Indicates whether the contradiction awaits review, was resolved, or was dismissed.
  createdAt: number; // Records when this conflict was detected.
  previousStatuses: Record<string, ClaimStatus>; // Remembers claim states so dismissing a false-positive conflict can restore them.
  resolution?: FactConflictResolution; // Stores the human or trusted-system decision when the conflict is resolved.
} // Ends FactConflict.

export interface FactConflictResolution { // Describes an explicit decision made by a trusted reviewer.
  mode: 'select-claim' | 'dismiss'; // Distinguishes choosing one assertion from dismissing a false-positive conflict.
  selectedClaimId?: string; // Identifies the winning assertion when one claim is selected.
  resolvedBy: string; // Identifies the human, application, or trusted process making the decision.
  reason: string; // Requires a readable reason so future maintainers can audit the choice.
  resolvedAt: number; // Records when the conflict was adjudicated.
} // Ends FactConflictResolution.

export interface AddClaimResult { // Returns a new assertion together with every contradiction it triggered.
  claim: FactClaim; // Returns the detached stored assertion.
  conflictIds: string[]; // Lists every newly opened contradiction involving this assertion.
} // Ends AddClaimResult.

export interface ClaimQuery { // Describes safe filters for reading the claim ledger.
  subjectId?: string; // Optionally limits results to one entity.
  predicate?: string; // Optionally limits results to one normalized predicate.
  scope?: FactScope; // Optionally limits results to one assertion domain.
  perspectiveCharacterId?: string; // Limits belief claims to the character whose perspective is active.
  asOf?: number; // Optionally requests claims valid at a particular story-time instant.
  minConfidence?: number; // Optionally applies a minimum confidence threshold.
  includeUnverified?: boolean; // Explicitly allows unverified claims to be returned with their status visible.
  includeDisputed?: boolean; // Explicitly allows claims involved in unresolved contradictions to be returned with warning labels.
  includeHistorical?: boolean; // Explicitly allows superseded and rejected claims for audit/history views.
} // Ends ClaimQuery.

export interface FactReconciliationSnapshot { // Defines the JSON persistence shape for the entire v3.5 ledger.
  version: 1; // Identifies the current snapshot schema.
  predicates: PredicatePolicy[]; // Preserves predicate cardinality rules across application restarts.
  claims: FactClaim[]; // Preserves all claims, including disputed and rejected assertions.
  conflicts: FactConflict[]; // Preserves open and previously resolved contradictions.
} // Ends FactReconciliationSnapshot.

const normalizePredicate = (value: string): string => value.normalize('NFKC').trim().toLocaleUpperCase('en').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/gu, ''); // Canonicalizes predicate keys while retaining multilingual letters and digits.
const normalizeValue = (value: string): string => value.normalize('NFKC').trim().toLocaleLowerCase('id').replace(/\s+/gu, ' '); // Compares values case-insensitively without changing their stored wording.
const clampConfidence = (value: number): number => Math.max(0, Math.min(1, value)); // Restricts confidence values to the documented zero-to-one interval.
const conflictIdFor = (a: string, b: string): string => `conflict:${[a, b].sort().join(':')}`; // Creates a stable conflict ID independent of claim insertion order.
const claimCopy = (claim: FactClaim): FactClaim => ({ ...claim, evidenceRefs: [...claim.evidenceRefs] }); // Returns a detached claim copy including a detached evidence-reference list.
const conflictCopy = (conflict: FactConflict): FactConflict => ({ ...conflict, claimIds: [...conflict.claimIds], previousStatuses: { ...conflict.previousStatuses }, resolution: conflict.resolution ? { ...conflict.resolution } : undefined }); // Copies nested conflict state so consumers cannot mutate the ledger.
const intervalsOverlap = (a: FactClaim, b: FactClaim): boolean => (a.validFrom ?? Number.NEGATIVE_INFINITY) < (b.validTo ?? Number.POSITIVE_INFINITY) && (b.validFrom ?? Number.NEGATIVE_INFINITY) < (a.validTo ?? Number.POSITIVE_INFINITY); // Treats missing endpoints as unbounded and uses half-open time intervals.
const isTerminalStatus = (status: ClaimStatus): boolean => status === 'superseded' || status === 'rejected'; // Identifies claims that no longer compete as current assertions.

export class FactReconciliationEngine { // Manages source-backed claims, contradiction detection, adjudication, and persistence.
  private predicates = new Map<string, PredicatePolicy>(); // Indexes cardinality rules by normalized predicate name.
  private claims = new Map<string, FactClaim>(); // Stores every assertion by stable claim ID without deleting history.
  private conflicts = new Map<string, FactConflict>(); // Stores contradictions separately from the assertions they connect.

  constructor(seedDefaults = true) { // Initializes the ledger with conservative common single-valued predicates when requested.
    if (seedDefaults) { // Allows tests or applications to start with an empty predicate registry when needed.
      this.registerPredicate({ predicate: 'CURRENT_EMPLOYER', cardinality: 'single', description: 'The organization currently employing a person.' }); // Prevents two simultaneous current employers from being silently treated as compatible facts.
      this.registerPredicate({ predicate: 'CURRENT_ROLE', cardinality: 'single', description: 'The primary current job title or formal role of an entity.' }); // Detects incompatible simultaneous claims about one primary role.
      this.registerPredicate({ predicate: 'CURRENT_RESIDENCE', cardinality: 'single', description: 'The current primary residence of a person or household.' }); // Detects incompatible simultaneous primary residence claims.
      this.registerPredicate({ predicate: 'CURRENT_LOCATION', cardinality: 'single', description: 'The current physical location of an entity at a specific story time.' }); // Detects incompatible location claims only when their valid-time intervals overlap.
      this.registerPredicate({ predicate: 'CURRENT_SPOUSE', cardinality: 'single', description: 'The current spouse value for a person in a monogamous relationship model.' }); // Uses an explicitly current and single-valued spouse slot rather than treating every spouse edge as exclusive.
      this.registerPredicate({ predicate: 'BIOLOGICAL_FATHER', cardinality: 'single', description: 'The biological father identity for a person.' }); // Detects conflicting father identities without collapsing father and mother roles.
      this.registerPredicate({ predicate: 'BIOLOGICAL_MOTHER', cardinality: 'single', description: 'The biological mother identity for a person.' }); // Detects conflicting mother identities without collapsing father and mother roles.
      this.registerPredicate({ predicate: 'OWNER', cardinality: 'single', description: 'The current owner of an individually identified asset.' }); // Prevents a single asset record from silently having two exclusive current owners.
      this.registerPredicate({ predicate: 'AGE', cardinality: 'single', description: 'The age value at a defined story-time point.' }); // Detects contradictory age values when their time intervals overlap.
      this.registerPredicate({ predicate: 'MARITAL_STATUS', cardinality: 'single', description: 'The current marital status of a person.' }); // Detects incompatible current marital-status claims.
      this.registerPredicate({ predicate: 'BLOOD_TYPE', cardinality: 'single', description: 'The recorded blood type of a person.' }); // Detects incompatible identity-level medical record claims without inferring health status.
    } // Ends default predicate registration.
  } // Ends constructor.

  registerPredicate(input: PredicatePolicy): PredicatePolicy { // Registers or updates a predicate's contradiction policy.
    const predicate = normalizePredicate(input.predicate); // Normalizes the policy key before storing it.
    if (!predicate || !input.description.trim()) throw new Error('A predicate policy requires a name and description.'); // Rejects incomplete predicate policies.
    const policy: PredicatePolicy = { ...input, predicate }; // Creates a normalized policy detached from caller-owned objects.
    this.predicates.set(predicate, policy); // Stores the cardinality policy for later claim comparisons.
    return { ...policy }; // Returns a defensive policy copy.
  } // Ends registerPredicate.

  addClaim(input: FactClaimInput): AddClaimResult { // Adds one assertion and opens conflicts only for configured single-valued predicates.
    if (!input.id.trim() || !input.subjectId.trim() || !input.object.trim() || !input.source.trim()) throw new Error('A fact claim requires id, subjectId, object, and source.'); // Rejects incomplete provenance or entity identity.
    const predicate = normalizePredicate(input.predicate); // Normalizes the relation before storing and comparing it.
    if (!predicate) throw new Error('A fact claim requires a non-empty predicate.'); // Rejects assertions without a usable relation key.
    if (input.scope === 'belief' && !input.sourceCharacterId?.trim()) throw new Error('A belief claim requires sourceCharacterId so it can remain perspective-scoped.'); // Refuses anonymous belief records that could leak across NPC minds.
    if (this.claims.has(input.id)) throw new Error(`Fact claim already exists: ${input.id}`); // Prevents accidental duplicate insertion under the same stable ID.
    if (input.confidence !== undefined && (input.confidence < 0 || input.confidence > 1)) throw new Error('Claim confidence must be between zero and one.'); // Rejects confidence values outside the documented interval.
    if (input.validFrom !== undefined && !Number.isFinite(input.validFrom)) throw new Error('validFrom must be a finite timestamp.'); // Validates the story-time lower boundary.
    if (input.validTo !== undefined && !Number.isFinite(input.validTo)) throw new Error('validTo must be a finite timestamp.'); // Validates the story-time upper boundary.
    if (input.validFrom !== undefined && input.validTo !== undefined && input.validTo <= input.validFrom) throw new Error('validTo must be later than validFrom.'); // Requires a non-empty half-open validity interval.
    const claim: FactClaim = { id: input.id, subjectId: input.subjectId, predicate, object: input.object, scope: input.scope, assertionType: input.assertionType, source: input.source, sourceRef: input.sourceRef, sourceCharacterId: input.sourceCharacterId, eventId: input.eventId, validFrom: input.validFrom, validTo: input.validTo, recordedAt: input.recordedAt ?? Date.now(), confidence: clampConfidence(input.confidence ?? 1), status: input.initialStatus ?? 'unverified', evidenceRefs: [...(input.evidenceRefs ?? [])], note: input.note }; // Creates a validated detached assertion and never promotes it based solely on its source label.
    const policy = this.predicates.get(predicate); // Looks up whether this predicate is explicitly defined as single-valued.
    const conflictIds: string[] = []; // Collects every new contradiction discovered during this insertion.
    if (policy?.cardinality === 'single') { // Runs conflict detection only when predicate semantics guarantee one simultaneous value.
      for (const existing of this.claims.values()) { // Compares the incoming claim with every retained assertion.
        if (existing.subjectId !== claim.subjectId || existing.predicate !== claim.predicate || existing.scope !== claim.scope) continue; // Requires exact entity, predicate, and assertion-domain agreement.
        if (claim.scope === 'belief' && existing.sourceCharacterId !== claim.sourceCharacterId) continue; // Compares subjective beliefs only when they belong to the same character's mind.
        if (isTerminalStatus(existing.status)) continue; // Ignores rejected and superseded assertions when checking current contradictions.
        if (normalizeValue(existing.object) === normalizeValue(claim.object)) continue; // Allows independent sources to corroborate the same value without creating a false conflict.
        if (!intervalsOverlap(existing, claim)) continue; // Allows different values when their story-time validity intervals do not overlap.
        const conflictId = conflictIdFor(existing.id, claim.id); // Creates a stable pair identifier for the conflicting assertions.
        const conflict: FactConflict = { id: conflictId, subjectId: claim.subjectId, predicate: claim.predicate, scope: claim.scope, sourceCharacterId: claim.scope === 'belief' ? claim.sourceCharacterId : undefined, claimIds: [existing.id, claim.id].sort(), status: 'open', createdAt: claim.recordedAt, previousStatuses: { [existing.id]: this.statusBeforeOpenConflicts(existing.id), [claim.id]: claim.status } }; // Preserves both prior statuses before marking this conflict unresolved.
        existing.status = 'disputed'; // Prevents the previously held value from being injected as unquestioned truth while the contradiction is open.
        existing.statusChangedAt = claim.recordedAt; // Records when the previous claim entered a disputed state without changing its original record time.
        claim.status = 'disputed'; // Prevents the incoming conflicting value from being injected as unquestioned truth while the contradiction is open.
        claim.statusChangedAt = claim.recordedAt; // Records when the new claim entered a disputed state.
        this.conflicts.set(conflictId, conflict); // Stores the contradiction without deleting either source assertion.
        conflictIds.push(conflictId); // Returns the newly created conflict to the caller for diagnostics or review UI.
      } // Ends comparison with prior assertions.
    } // Ends single-valued predicate conflict detection.
    this.claims.set(claim.id, claim); // Stores the new claim after conflict records have been prepared.
    return { claim: claimCopy(claim), conflictIds }; // Returns detached data so the caller cannot mutate ledger state.
  } // Ends addClaim.

  getClaim(claimId: string): FactClaim | undefined { // Retrieves one assertion by stable ID.
    const claim = this.claims.get(claimId); // Looks up the stored assertion.
    return claim ? claimCopy(claim) : undefined; // Returns a defensive copy or undefined when missing.
  } // Ends getClaim.

  getConflict(conflictId: string): FactConflict | undefined { // Retrieves one contradiction by stable ID.
    const conflict = this.conflicts.get(conflictId); // Looks up the stored conflict.
    return conflict ? conflictCopy(conflict) : undefined; // Returns a defensive copy or undefined when missing.
  } // Ends getConflict.

  listConflicts(status?: ConflictStatus): FactConflict[] { // Lists contradictions, optionally filtered by their adjudication state.
    return [...this.conflicts.values()].filter(conflict => !status || conflict.status === status).map(conflictCopy); // Filters and copies the conflict records without exposing internal maps.
  } // Ends listConflicts.

  confirmClaim(claimId: string, confirmedBy: string, reason: string, confirmedAt = Date.now()): FactClaim { // Explicitly confirms a claim only when no unresolved conflict still challenges it.
    const claim = this.requireClaim(claimId); // Requires the assertion to exist.
    if (!confirmedBy.trim() || !reason.trim()) throw new Error('Claim confirmation requires confirmedBy and reason.'); // Requires an auditable reviewer and explanation.
    if (this.hasOpenConflict(claimId)) throw new Error(`Cannot confirm a claim while it has an open contradiction: ${claimId}`); // Prevents one side of a live conflict from being promoted silently.
    claim.status = 'confirmed'; // Marks the assertion confirmed only after the explicit caller decision.
    claim.note = [claim.note, `Confirmed by ${confirmedBy}: ${reason}`].filter(Boolean).join(' | '); // Preserves the adjudication note alongside the original claim note.
    claim.statusChangedAt = confirmedAt; // Records the confirmation time while preserving the original recordedAt source timestamp.
    return claimCopy(claim); // Returns the confirmed claim as a detached record.
  } // Ends confirmClaim.

  supersedeClaim(claimId: string, supersededAt: number, supersededBy: string, reason: string): FactClaim { // Ends a formerly true claim at an explicit story-time point while retaining it as history.
    const claim = this.requireClaim(claimId); // Requires the assertion to exist before its validity interval can be closed.
    if (!Number.isFinite(supersededAt) || !supersededBy.trim() || !reason.trim()) throw new Error('Claim supersession requires a finite timestamp, supersededBy, and reason.'); // Requires a traceable transition time and explanation.
    if (isTerminalStatus(claim.status)) throw new Error(`Claim is already historical or rejected: ${claimId}`); // Prevents repeated supersession or revival of a rejected assertion.
    if (this.hasOpenConflict(claimId)) throw new Error(`Resolve open contradictions before superseding a disputed claim: ${claimId}`); // Prevents a disputed assertion from being silently removed from current review.
    if (claim.validFrom !== undefined && supersededAt <= claim.validFrom) throw new Error('Supersession time must be later than the claim validFrom time.'); // Requires a non-empty period during which the claim was valid.
    claim.validTo = supersededAt; // Closes the original story-time interval without deleting the assertion.
    claim.status = 'superseded'; // Retains the claim as a former value rather than treating it as currently true.
    claim.statusChangedAt = supersededAt; // Records the exact transition time separately from the source record time.
    claim.note = [claim.note, `Superseded by ${supersededBy}: ${reason}`].filter(Boolean).join(' | '); // Preserves who changed the world state and why.
    return claimCopy(claim); // Returns the updated historical claim as a detached record.
  } // Ends supersedeClaim.

  rejectClaim(claimId: string, rejectedBy: string, reason: string, rejectedAt = Date.now()): FactClaim { // Rejects a claim explicitly when it is not part of an unresolved contradiction.
    const claim = this.requireClaim(claimId); // Requires the assertion to exist.
    if (!rejectedBy.trim() || !reason.trim()) throw new Error('Claim rejection requires rejectedBy and reason.'); // Requires an auditable reviewer and explanation.
    if (this.hasOpenConflict(claimId)) throw new Error(`Resolve the open contradiction before independently rejecting this claim: ${claimId}`); // Prevents one side of an unresolved conflict from being rejected without selecting a winner.
    if (claim.status === 'superseded' || claim.status === 'rejected') throw new Error(`Claim is already historical or rejected: ${claimId}`); // Prevents redundant terminal-state mutations.
    claim.status = 'rejected'; // Marks the assertion as false or unusable without deleting its source record.
    claim.statusChangedAt = rejectedAt; // Records when the explicit rejection occurred.
    claim.note = [claim.note, `Rejected by ${rejectedBy}: ${reason}`].filter(Boolean).join(' | '); // Preserves the reason for future audits.
    return claimCopy(claim); // Returns the rejected claim as a detached record.
  } // Ends rejectClaim.

  resolveConflict(conflictId: string, selectedClaimId: string, resolvedBy: string, reason: string, resolvedAt = Date.now()): FactConflict { // Resolves a contradiction by explicitly selecting one retained assertion.
    const conflict = this.requireConflict(conflictId); // Requires the contradiction to exist before resolution.
    if (conflict.status !== 'open') throw new Error(`Conflict is not open: ${conflictId}`); // Prevents a previously resolved conflict from being overwritten accidentally.
    if (!conflict.claimIds.includes(selectedClaimId)) throw new Error('The selected claim must belong to the conflict.'); // Prevents selecting an unrelated assertion as the winner.
    if (!resolvedBy.trim() || !reason.trim()) throw new Error('Conflict resolution requires resolvedBy and reason.'); // Requires a traceable adjudication reason.
    for (const claimId of conflict.claimIds) { // Applies the explicit resolution to every assertion participating in this conflict.
      const claim = this.requireClaim(claimId); // Requires each conflict participant to remain present in the ledger.
      claim.status = claimId === selectedClaimId ? 'confirmed' : 'rejected'; // Confirms the selected version and rejects competing values without deleting them.
      claim.statusChangedAt = resolvedAt; // Records the adjudication time without overwriting when the claim first entered the ledger.
      claim.note = [claim.note, `Conflict ${conflictId} resolved by ${resolvedBy}: ${reason}`].filter(Boolean).join(' | '); // Attaches the decision explanation to each affected assertion.
    } // Ends conflict participant updates.
    conflict.status = 'resolved'; // Closes the contradiction only after an explicit winner was chosen.
    conflict.resolution = { mode: 'select-claim', selectedClaimId, resolvedBy, reason, resolvedAt }; // Stores the who, why, when, and chosen claim.
    this.refreshOpenDisputes(resolvedAt); // Keeps any claims involved in other unresolved conflicts marked disputed at the adjudication time.
    return conflictCopy(conflict); // Returns the fully adjudicated conflict record.
  } // Ends resolveConflict.

  dismissConflict(conflictId: string, dismissedBy: string, reason: string, dismissedAt = Date.now()): FactConflict { // Dismisses a false-positive conflict without deleting either assertion.
    const conflict = this.requireConflict(conflictId); // Requires the contradiction to exist.
    if (conflict.status !== 'open') throw new Error(`Conflict is not open: ${conflictId}`); // Prevents dismissed or resolved conflicts from being changed again.
    if (!dismissedBy.trim() || !reason.trim()) throw new Error('Conflict dismissal requires dismissedBy and reason.'); // Requires an auditable explanation for dismissing the warning.
    conflict.status = 'dismissed'; // Marks this comparison as a known false positive or non-conflict.
    conflict.resolution = { mode: 'dismiss', resolvedBy: dismissedBy, reason, resolvedAt: dismissedAt }; // Stores the dismissal provenance.
    this.refreshOpenDisputes(dismissedAt); // Restores claims only after considering every other open or previously adjudicated conflict.
    return conflictCopy(conflict); // Returns the dismissed conflict with its full audit reason.
  } // Ends dismissConflict.

  query(query: ClaimQuery = {}): FactClaim[] { // Retrieves claims using explicit status and temporal filters.
    const predicate = query.predicate ? normalizePredicate(query.predicate) : undefined; // Normalizes the optional predicate filter once.
    return [...this.claims.values()].filter(claim => { // Evaluates every stored claim against the requested constraints.
      if (query.subjectId && claim.subjectId !== query.subjectId) return false; // Excludes assertions about other entities.
      if (predicate && claim.predicate !== predicate) return false; // Excludes assertions using another relation key.
      if (query.scope && claim.scope !== query.scope) return false; // Prevents beliefs or rumors from being mixed into world-truth queries.
      if (query.scope === 'belief' && query.perspectiveCharacterId && claim.sourceCharacterId !== query.perspectiveCharacterId) return false; // Prevents one NPC's beliefs from leaking into another character's mental context.
      if (claim.confidence < (query.minConfidence ?? 0)) return false; // Applies the caller's evidence-confidence threshold.
      if (query.asOf === undefined && claim.validTo !== undefined) return false; // Excludes claims with a closed validity interval from the current-state view.
      if (query.asOf !== undefined && ((claim.validFrom !== undefined && claim.validFrom > query.asOf) || (claim.validTo !== undefined && query.asOf >= claim.validTo))) return false; // Enforces story-time validity for historical lookups.
      if ((claim.status === 'unverified' && !query.includeUnverified) || (claim.status === 'disputed' && !query.includeDisputed)) return false; // Keeps unverified and disputed assertions out of ordinary trusted context.
      if ((claim.status === 'superseded' || claim.status === 'rejected') && !query.includeHistorical) return false; // Keeps old or rejected assertions out of present-world context by default.
      if (this.hasOpenConflict(claim.id) && !query.includeDisputed) return false; // Fails closed even if a conflicting claim somehow retained a non-disputed status.
      return true; // Keeps only claims that pass every requested constraint.
    }).sort((a, b) => a.subjectId.localeCompare(b.subjectId) || a.predicate.localeCompare(b.predicate) || a.recordedAt - b.recordedAt || a.id.localeCompare(b.id)).map(claimCopy); // Sorts deterministically by entity, predicate, record time, and stable ID.
  } // Ends query.

  history(subjectId?: string, predicate?: string): FactClaim[] { // Returns all known assertions for an entity or predicate, including rejected and superseded records.
    const normalized = predicate ? normalizePredicate(predicate) : undefined; // Normalizes the optional predicate filter.
    return [...this.claims.values()].filter(claim => (!subjectId || claim.subjectId === subjectId) && (!normalized || claim.predicate === normalized)).sort((a, b) => a.recordedAt - b.recordedAt || a.id.localeCompare(b.id)).map(claimCopy); // Retains every historical status in chronological record order.
  } // Ends history.

  renderForPrompt(options: ClaimQuery = {}): string { // Renders only suitably trusted assertions and visibly marks uncertainty when requested.
    const promptScope = options.scope ?? 'world'; // Defaults ordinary roleplay prompts to objective world truth rather than beliefs, rumors, or plans.
    if (promptScope === 'belief' && !options.perspectiveCharacterId) return 'FACT RECONCILIATION: A belief prompt requires an explicit perspectiveCharacterId; no character beliefs were exposed.'; // Fails closed when the caller asks for subjective memories without naming whose mind is active.
    const claims = this.query({ ...options, scope: promptScope, includeUnverified: options.includeUnverified ?? false, includeDisputed: options.includeDisputed ?? false }); // Retrieves prompt-safe claims while keeping uncertain categories opt-in.
    const lines = claims.map(claim => `- ${claim.subjectId} ${claim.predicate} ${claim.object} [scope=${claim.scope}; status=${claim.status}; source=${claim.source}; confidence=${claim.confidence}]`); // Labels every fact with scope, status, provenance, and confidence.
    const openConflicts = this.listConflicts('open').filter(conflict => (!options.subjectId || conflict.subjectId === options.subjectId) && (!options.predicate || conflict.predicate === normalizePredicate(options.predicate)) && conflict.scope === promptScope && (promptScope !== 'belief' || !options.perspectiveCharacterId || conflict.sourceCharacterId === options.perspectiveCharacterId)); // Finds unresolved conflicts only inside the requested perspective-safe assertion domain.
    const warnings = openConflicts.map(conflict => `- CONFLICT ${conflict.id}: competing claims ${conflict.claimIds.join(' vs ')} for ${conflict.subjectId} ${conflict.predicate}; do not present either value as confirmed truth.`); // Explicitly tells the roleplay model not to choose a side silently.
    if (!lines.length && !warnings.length) return 'FACT RECONCILIATION: No confirmed facts or active conflicts are available for this context.'; // Avoids inventing facts when the ledger has no relevant assertions.
    return ['FACT RECONCILIATION CONTEXT:', ...lines, ...(warnings.length ? ['OPEN CONTRADICTIONS (unresolved; never silently pick a value):', ...warnings] : [])].join('\n'); // Returns confirmed facts plus clear conflict warnings in a compact prompt block.
  } // Ends renderForPrompt.

  toJSON(): FactReconciliationSnapshot { // Serializes predicate policies, claims, and conflict history for campaign persistence.
    return { version: 1, predicates: [...this.predicates.values()].map(policy => ({ ...policy })), claims: [...this.claims.values()].map(claimCopy), conflicts: [...this.conflicts.values()].map(conflictCopy) }; // Returns a detached snapshot without losing disputed source material.
  } // Ends toJSON.

  static fromJSON(snapshot: FactReconciliationSnapshot): FactReconciliationEngine { // Restores a complete v3.5 ledger from a saved JSON snapshot.
    if (snapshot.version !== 1) throw new Error(`Unsupported fact-reconciliation snapshot version: ${snapshot.version}`); // Rejects unknown schema versions instead of misreading saved data.
    const engine = new FactReconciliationEngine(false); // Creates an empty engine so custom predicate policies are restored exactly.
    for (const policy of snapshot.predicates) engine.registerPredicate(policy); // Restores every predicate policy through normal validation.
    for (const claim of snapshot.claims) engine.claims.set(claim.id, claimCopy(claim)); // Restores every retained assertion, including disputed and historical claims.
    for (const conflict of snapshot.conflicts) engine.conflicts.set(conflict.id, conflictCopy(conflict)); // Restores open and resolved contradictions without recalculating their adjudication history.
    return engine; // Returns the reconstructed ledger.
  } // Ends fromJSON.

  private requireClaim(claimId: string): FactClaim { // Retrieves a required claim or raises a clear validation error.
    const claim = this.claims.get(claimId); // Looks up the requested assertion.
    if (!claim) throw new Error(`Unknown fact claim: ${claimId}`); // Prevents mutations of missing claims.
    return claim; // Returns the internal record for controlled engine mutations.
  } // Ends requireClaim.

  private requireConflict(conflictId: string): FactConflict { // Retrieves a required contradiction or raises a clear validation error.
    const conflict = this.conflicts.get(conflictId); // Looks up the requested conflict record.
    if (!conflict) throw new Error(`Unknown fact conflict: ${conflictId}`); // Prevents resolution of a conflict that was never recorded.
    return conflict; // Returns the internal record for controlled engine mutations.
  } // Ends requireConflict.

  private hasOpenConflict(claimId: string): boolean { // Checks whether an assertion is still part of any unresolved contradiction.
    return [...this.conflicts.values()].some(conflict => conflict.status === 'open' && conflict.claimIds.includes(claimId)); // Requires all relevant conflicts to be closed before treating a disputed fact as confirmed.
  } // Ends hasOpenConflict.

  private statusBeforeOpenConflicts(claimId: string): ClaimStatus { // Finds the undisputed status that existed before a claim entered its first currently open conflict.
    const earliest = [...this.conflicts.values()].filter(conflict => conflict.status === 'open' && conflict.claimIds.includes(claimId)).sort((a, b) => a.createdAt - b.createdAt)[0]; // Finds the earliest unresolved conflict involving this claim.
    return earliest?.previousStatuses[claimId] ?? this.requireClaim(claimId).status; // Reuses the original baseline when later conflicts arrive while this claim is already disputed.
  } // Ends statusBeforeOpenConflicts.

  private statusFromClosedConflicts(claimId: string): ClaimStatus | undefined { // Reconstructs the latest explicit decision after no open conflict remains for a claim.
    const resolved = [...this.conflicts.values()].filter(conflict => conflict.status === 'resolved' && conflict.claimIds.includes(claimId)).sort((a, b) => (b.resolution?.resolvedAt ?? 0) - (a.resolution?.resolvedAt ?? 0))[0]; // Finds the latest trusted conflict decision involving this claim.
    if (resolved?.resolution?.mode === 'select-claim') return resolved.resolution.selectedClaimId === claimId ? 'confirmed' : 'rejected'; // Applies the latest explicit winner/loser decision when one exists.
    const dismissed = [...this.conflicts.values()].filter(conflict => conflict.status === 'dismissed' && conflict.claimIds.includes(claimId)).sort((a, b) => a.createdAt - b.createdAt); // Orders dismissed false-positive conflicts from earliest to latest.
    for (const conflict of dismissed) { // Searches for the original status captured before any overlapping false-positive conflict.
      const previous = conflict.previousStatuses[claimId]; // Retrieves the status that existed before this conflict was opened.
      if (previous && previous !== 'disputed') return previous; // Restores a meaningful undisputed state instead of leaving stale disputed status behind.
    } // Ends dismissed-conflict baseline search.
    return undefined; // Leaves the current status unchanged when no closed decision provides a safe replacement.
  } // Ends statusFromClosedConflicts.

  private refreshOpenDisputes(changedAt = Date.now()): void { // Reconstructs claim status after any conflict is resolved or dismissed.
    for (const claim of this.claims.values()) { // Visits every retained claim because conflicts can overlap in a multi-claim cluster.
      if (this.hasOpenConflict(claim.id)) { // Gives unresolved contradictions priority over any prior decision.
        claim.status = 'disputed'; // Keeps every participant in an open conflict visibly disputed.
        claim.statusChangedAt = changedAt; // Records when the claim was last reaffirmed as disputed.
      } else { // Restores a resolved or pre-conflict status when no unresolved contradiction remains.
        const restoredStatus = this.statusFromClosedConflicts(claim.id); // Reconstructs the best supported status from adjudication history.
        if (restoredStatus) claim.status = restoredStatus; // Applies only a status backed by a recorded resolution or dismissal.
        if (restoredStatus) claim.statusChangedAt = changedAt; // Records when the resolved status became active again.
      } // Ends non-open conflict handling.
    } // Ends claim scan.
  } // Ends refreshOpenDisputes.
} // Ends FactReconciliationEngine.
