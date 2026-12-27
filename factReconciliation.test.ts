import { FactReconciliationEngine } from './factReconciliation'; // Imports the v3.5 ledger and its contradiction policies.

function assert(ok: unknown, message: string): asserts ok { // Defines a standalone assertion helper for deterministic tests.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops the suite immediately when one invariant fails.
} // Ends assert.

const engine = new FactReconciliationEngine(); // Creates the default predicate registry for the main scenario.
const firstEmployer = engine.addClaim({ id: 'claim:dhanu:employer:one', subjectId: 'character:dhanu', predicate: 'CURRENT_EMPLOYER', object: 'Northstar Holdings', scope: 'world', assertionType: 'canon', source: 'user-canon:initial employer', validFrom: 0, validTo: 100, recordedAt: 10, confidence: 1, initialStatus: 'confirmed' }); // Seeds an explicitly confirmed employer fact with a finite story-time interval.
assert(firstEmployer.claim.status === 'confirmed' && firstEmployer.conflictIds.length === 0, 'The first employer assertion is stored without conflict'); // Verifies that a single assertion does not create a contradiction.
const secondEmployer = engine.addClaim({ id: 'claim:dhanu:employer:two', subjectId: 'character:dhanu', predicate: 'CURRENT_EMPLOYER', object: 'Helios Group', scope: 'world', assertionType: 'reported', source: 'scene-dialogue:employer claim', validFrom: 50, recordedAt: 20, confidence: 0.8 }); // Adds an overlapping but incompatible employer claim from a different source.
assert(secondEmployer.claim.status === 'disputed' && secondEmployer.conflictIds.length === 1, 'Overlapping single-valued employer claims create an open contradiction'); // Confirms the incoming assertion is not silently preferred.
assert(engine.getClaim(firstEmployer.claim.id)?.status === 'disputed', 'The previously confirmed employer is also marked disputed while challenged'); // Prevents the earlier value from remaining unquestioned truth.
assert(engine.listConflicts('open').length === 1, 'The contradictory employer claims are stored in an open conflict'); // Confirms the conflict is independently auditable.
assert(engine.query({ subjectId: 'character:dhanu', predicate: 'CURRENT_EMPLOYER' }).length === 0, 'Default prompt retrieval withholds both sides of an unresolved conflict'); // Fails closed rather than injecting contradictory employer values.
const conflictPrompt = engine.renderForPrompt({ subjectId: 'character:dhanu' }); // Renders the open-conflict warning for a character-specific prompt.
assert(conflictPrompt.includes('OPEN CONTRADICTIONS') && conflictPrompt.includes('do not present either value as confirmed truth'), 'Prompt context warns the model not to choose either employer claim'); // Makes uncertainty explicit to the roleplay model.
assert(!conflictPrompt.includes('Northstar Holdings') && !conflictPrompt.includes('Helios Group'), 'Unresolved claim values are withheld from ordinary prompt context'); // Ensures neither disputed employer leaks as factual canon.
const resolved = engine.resolveConflict(secondEmployer.conflictIds[0], secondEmployer.claim.id, 'campaign-owner', 'The newer employment contract was explicitly confirmed in canon.', 30); // Selects the newer employer only through an explicit trusted decision.
assert(resolved.status === 'resolved' && resolved.resolution?.selectedClaimId === secondEmployer.claim.id, 'Conflict resolution records the selected assertion and reviewer'); // Verifies the adjudication metadata is retained.
assert(engine.getClaim(secondEmployer.claim.id)?.status === 'confirmed', 'The explicitly selected employer claim becomes confirmed'); // Confirms only the chosen assertion is promoted.
assert(engine.getClaim(firstEmployer.claim.id)?.status === 'rejected', 'The competing employer claim is retained as rejected rather than deleted'); // Preserves the incorrect earlier claim for audit.
assert(engine.query({ subjectId: 'character:dhanu', predicate: 'CURRENT_EMPLOYER' }).map(claim => claim.object).join('|') === 'Helios Group', 'Default retrieval now returns only the resolved employer'); // Ensures the trusted context exposes only the winning claim.
assert(engine.history('character:dhanu', 'CURRENT_EMPLOYER').length === 2, 'Historical audit retains both conflicting employer assertions'); // Verifies that reconciliation never erases the rejected value.

const timelineEngine = new FactReconciliationEngine(); // Creates an isolated ledger for non-overlapping temporal assertions.
timelineEngine.addClaim({ id: 'claim:person:home:old', subjectId: 'character:person', predicate: 'CURRENT_RESIDENCE', object: 'Casa A', scope: 'world', assertionType: 'canon', source: 'lorebook:old residence', validFrom: 0, validTo: 10, recordedAt: 1, initialStatus: 'confirmed' }); // Records a residence that ended at story-time ten.
const nextHome = timelineEngine.addClaim({ id: 'claim:person:home:new', subjectId: 'character:person', predicate: 'CURRENT_RESIDENCE', object: 'Casa B', scope: 'world', assertionType: 'observed', source: 'scene:arrival at new residence', validFrom: 10, recordedAt: 2, initialStatus: 'unverified' }); // Records the new residence beginning exactly when the former one ends.
assert(nextHome.conflictIds.length === 0, 'Adjacent non-overlapping validity intervals are not contradictory'); // Confirms half-open time ranges permit sequential state changes.

const socialEngine = new FactReconciliationEngine(); // Creates a ledger for relations that legitimately accept multiple values.
socialEngine.registerPredicate({ predicate: 'FRIEND_OF', cardinality: 'multiple', description: 'A person can have more than one friend.' }); // Configures friendship as a multi-valued relation.
socialEngine.addClaim({ id: 'claim:dhanu:friend:a', subjectId: 'character:dhanu', predicate: 'FRIEND_OF', object: 'character:satria-dirgantara', scope: 'world', assertionType: 'canon', source: 'user-canon:Satria is Dhanu friend', initialStatus: 'confirmed' }); // Stores the first explicit friendship edge.
const secondFriend = socialEngine.addClaim({ id: 'claim:dhanu:friend:b', subjectId: 'character:dhanu', predicate: 'FRIEND_OF', object: 'character:siska', scope: 'world', assertionType: 'canon', source: 'user-canon:Siska is Dhanu college friend', initialStatus: 'confirmed' }); // Stores a second valid friendship edge for the same person.
assert(secondFriend.conflictIds.length === 0, 'Multi-valued friendship facts do not conflict with each other'); // Prevents the reconciler from treating every different relation target as contradictory.

const scopeEngine = new FactReconciliationEngine(); // Creates a separate ledger for objective fact versus character belief separation.
scopeEngine.addClaim({ id: 'claim:location:world', subjectId: 'character:nadia', predicate: 'CURRENT_LOCATION', object: 'Penthouse', scope: 'world', assertionType: 'observed', source: 'scene:visible presence', initialStatus: 'confirmed' }); // Stores the objective observed location.
const beliefClaim = scopeEngine.addClaim({ id: 'claim:location:belief', subjectId: 'character:nadia', predicate: 'CURRENT_LOCATION', object: 'Office', scope: 'belief', assertionType: 'belief', source: 'mind:satria assumes Nadia is at office', sourceCharacterId: 'character:satria' }); // Stores another character's mistaken belief in its own scope.
assert(beliefClaim.conflictIds.length === 0, 'A character belief does not overwrite or contradict world truth in the same ledger scope'); // Keeps subjective beliefs distinct from objective state.
assert(scopeEngine.query({ scope: 'world' }).length === 1 && scopeEngine.query({ scope: 'belief' }).length === 0, 'World queries do not return character beliefs by default'); // Confirms retrieval can request objective truth without importing private mental records.
assert(scopeEngine.query({ scope: 'belief', includeUnverified: true }).length === 1, 'Belief claims remain individually retrievable when explicitly requested'); // Makes subjective information available to the correct character-mind integration.
scopeEngine.addClaim({ id: 'claim:location:belief:rania', subjectId: 'character:nadia', predicate: 'CURRENT_LOCATION', object: 'Hotel', scope: 'belief', assertionType: 'belief', source: 'mind:rania assumes Nadia is at hotel', sourceCharacterId: 'character:rania' }); // Stores a separate character's belief about Nadia's location.

const unscopedMindContext = scopeEngine.renderForPrompt({ scope: 'belief', includeUnverified: true }); // Attempts to render beliefs without identifying whose perspective is active.
assert(unscopedMindContext.includes('requires an explicit perspectiveCharacterId') && !unscopedMindContext.includes('Office'), 'Unscoped belief prompts fail closed instead of exposing every NPC mind'); // Blocks accidental all-character belief leakage.
const satriaMindContext = scopeEngine.renderForPrompt({ scope: 'belief', perspectiveCharacterId: 'character:satria', includeUnverified: true }); // Renders only Satria's subjective beliefs rather than another NPC's thoughts.
assert(satriaMindContext.includes('Office') && !satriaMindContext.includes('Hotel'), 'Belief prompt filtering prevents one character mind from leaking into another'); // Verifies perspective-specific mind isolation in the reconciliation layer.
const defaultWorldContext = scopeEngine.renderForPrompt(); // Renders the default objective world context.
assert(defaultWorldContext.includes('Penthouse') && !defaultWorldContext.includes('Office'), 'Default prompt rendering excludes subjective beliefs'); // Ensures subjective assertions never enter world context by default.

const unknownPredicateEngine = new FactReconciliationEngine(); // Creates a ledger where an unregistered predicate has no assumed cardinality.
unknownPredicateEngine.addClaim({ id: 'claim:asset:relation:a', subjectId: 'asset:car', predicate: 'ASSOCIATED_WITH', object: 'character:dhanu', scope: 'world', assertionType: 'inference', source: 'test:association A' }); // Adds one association claim without declaring its cardinality.
const otherAssociation = unknownPredicateEngine.addClaim({ id: 'claim:asset:relation:b', subjectId: 'asset:car', predicate: 'ASSOCIATED_WITH', object: 'character:nadia', scope: 'world', assertionType: 'inference', source: 'test:association B' }); // Adds another association without assuming the first one must be false.
assert(otherAssociation.conflictIds.length === 0, 'Unknown predicates do not trigger speculative contradiction detection'); // Requires explicit predicate semantics before automatic conflict generation.

const dismissalEngine = new FactReconciliationEngine(); // Creates a separate ledger to verify false-positive dismissal and status restoration.
const confirmedBeforeDismissal = dismissalEngine.addClaim({ id: 'claim:vehicle:owner:a', subjectId: 'asset:vehicle', predicate: 'OWNER', object: 'character:dhanu', scope: 'world', assertionType: 'canon', source: 'user-canon:vehicle ownership', initialStatus: 'confirmed' }); // Seeds a confirmed ownership assertion.
const challengedForDismissal = dismissalEngine.addClaim({ id: 'claim:vehicle:owner:b', subjectId: 'asset:vehicle', predicate: 'OWNER', object: 'character:nadia', scope: 'world', assertionType: 'reported', source: 'scene:ambiguous pronoun' }); // Adds a conflicting report that may later be identified as a false positive.
assert(challengedForDismissal.conflictIds.length === 1, 'The false-positive ownership report opens a reviewable conflict'); // Confirms the report is not silently ignored.
dismissalEngine.dismissConflict(challengedForDismissal.conflictIds[0], 'campaign-owner', 'The dialogue referred to the passenger, not the owner.', 40); // Dismisses the conflict after the ambiguous dialogue is resolved.
assert(dismissalEngine.getClaim(confirmedBeforeDismissal.claim.id)?.status === 'confirmed', 'Dismissal restores the original confirmed ownership claim'); // Confirms a false-positive warning does not permanently poison valid canon.
assert(dismissalEngine.getClaim(challengedForDismissal.claim.id)?.status === 'unverified', 'Dismissal restores the unverified status of the mistaken report'); // Preserves the difference between confirmed canon and unverified dialogue.
const clusterEngine = new FactReconciliationEngine(); // Creates a ledger for three mutually incompatible claims that form an overlapping conflict cluster.
const clusterA = clusterEngine.addClaim({ id: 'claim:cluster:a', subjectId: 'character:employee', predicate: 'CURRENT_EMPLOYER', object: 'Company A', scope: 'world', assertionType: 'canon', source: 'test:cluster A', initialStatus: 'confirmed', recordedAt: 1 }); // Seeds the original confirmed employer value.
const clusterB = clusterEngine.addClaim({ id: 'claim:cluster:b', subjectId: 'character:employee', predicate: 'CURRENT_EMPLOYER', object: 'Company B', scope: 'world', assertionType: 'reported', source: 'test:cluster B', recordedAt: 2 }); // Adds a second employer value that conflicts with the first.
const clusterC = clusterEngine.addClaim({ id: 'claim:cluster:c', subjectId: 'character:employee', predicate: 'CURRENT_EMPLOYER', object: 'Company C', scope: 'world', assertionType: 'reported', source: 'test:cluster C', recordedAt: 3 }); // Adds a third employer value that conflicts with both prior values.
assert(clusterC.conflictIds.length === 2 && clusterEngine.listConflicts('open').length === 3, 'Three contradictory claims create a complete set of pairwise review records'); // Confirms every competing pair remains explicitly tracked.
for (const conflict of clusterEngine.listConflicts('open')) clusterEngine.dismissConflict(conflict.id, 'campaign-owner', 'The three records refer to distinct time periods after source review.', 50); // Dismisses all false-positive pair conflicts after a trusted review.
assert(clusterEngine.listConflicts('open').length === 0, 'Dismissing every pair closes the entire conflict cluster'); // Confirms no open contradiction remains.
assert(clusterEngine.getClaim(clusterA.claim.id)?.status === 'confirmed', 'The original confirmed status survives a multi-conflict dismissal'); // Ensures overlapping conflicts do not permanently downgrade trusted canon.
assert(clusterEngine.getClaim(clusterB.claim.id)?.status === 'unverified' && clusterEngine.getClaim(clusterC.claim.id)?.status === 'unverified', 'Unverified reports recover their original status after all false-positive conflicts are dismissed'); // Restores the original uncertainty of later reports.

const temporalEngine = new FactReconciliationEngine(); // Creates a ledger for explicit single-valued state transitions.
const oldRole = temporalEngine.addClaim({ id: 'claim:character:role:old', subjectId: 'character:employee', predicate: 'CURRENT_ROLE', object: 'Legal Manager', scope: 'world', assertionType: 'canon', source: 'lorebook:old role', validFrom: 0, recordedAt: 1, initialStatus: 'confirmed' }); // Records the former role as a confirmed world fact.
const supersededRole = temporalEngine.supersedeClaim(oldRole.claim.id, 25, 'campaign-owner', 'The character was formally promoted.'); // Ends the old role at the promotion time while retaining its history.
assert(supersededRole.status === 'superseded' && supersededRole.validTo === 25, 'Supersession closes the old claim interval instead of deleting it'); // Confirms the old role remains a historical claim.
const newRole = temporalEngine.addClaim({ id: 'claim:character:role:new', subjectId: 'character:employee', predicate: 'CURRENT_ROLE', object: 'Chief Legal Officer', scope: 'world', assertionType: 'canon', source: 'user-canon:promotion', validFrom: 25, recordedAt: 26, initialStatus: 'confirmed' }); // Adds the new role beginning exactly when the old role ended.
assert(newRole.conflictIds.length === 0, 'A replacement claim beginning at the supersession time is not contradictory'); // Confirms the temporal boundary permits a clean state transition.
assert(temporalEngine.query({ subjectId: 'character:employee', predicate: 'CURRENT_ROLE' }).map(claim => claim.object).join('|') === 'Chief Legal Officer', 'Current-state retrieval excludes the superseded role'); // Ensures only the current role enters ordinary prompts.
assert(temporalEngine.history('character:employee', 'CURRENT_ROLE').length === 2, 'Role history preserves both old and new claims'); // Retains the former job title for historical scenes.

const saved = engine.toJSON(); // Serializes the resolved main scenario, including its rejected competing assertion and conflict history.
const restored = FactReconciliationEngine.fromJSON(saved); // Restores the serialized ledger using its versioned schema.
assert(restored.query({ subjectId: 'character:dhanu', predicate: 'CURRENT_EMPLOYER' }).length === 1, 'Persistence restores the confirmed current employer'); // Confirms saved state retains the result used by prompt retrieval.
assert(restored.history('character:dhanu', 'CURRENT_EMPLOYER').length === 2, 'Persistence retains rejected historical claims'); // Confirms rejected source material is still auditable after reload.
assert(restored.listConflicts('resolved').length === 1, 'Persistence retains the adjudication history'); // Confirms resolved contradictions survive restart.

console.log('All v3.5 fact reconciliation and contradiction tests passed.'); // Prints a clear success marker when every invariant has passed.
