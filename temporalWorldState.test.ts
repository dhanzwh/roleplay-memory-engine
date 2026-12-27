import { TemporalWorldStateEngine } from './temporalWorldState'; // Imports the temporal engine under test.

function assert(ok: unknown, message: string): asserts ok { // Defines a small assertion helper for standalone tests.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops the suite immediately when an expectation fails.
} // Ends assert.

const world = new TemporalWorldStateEngine(); // Creates an empty world-state database for isolated tests.
const t1 = Date.UTC(2026, 0, 1); // Defines a deterministic fictional timeline start.
const t2 = Date.UTC(2026, 5, 1); // Defines a later transition point in the fictional timeline.
world.addFact({ id: 'job:dhanu:old', subjectId: 'character:dhanu', predicate: 'WORKS_AT', object: 'company:old', kind: 'employment', validFrom: t1, recordedAt: t1, source: 'canon:initial-job' }, 'event:job:old'); // Adds Dhanu's original employment as a current fact.
world.planFact({ id: 'job:dhanu:new-plan', subjectId: 'character:dhanu', predicate: 'WORKS_AT', object: 'company:new', kind: 'employment', validFrom: t2, recordedAt: t1, source: 'message:future-job-plan' }, 'event:job:new-plan'); // Records a future job intention without replacing the current employer.
assert(world.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT' }).length === 1, 'future plan does not replace current employment'); // Confirms planned facts are excluded from current truth.
assert(world.query({ includePlanned: true }).some(fact => fact.id === 'job:dhanu:new-plan'), 'planned facts can be retrieved explicitly'); // Confirms plans remain accessible when requested.
world.activatePlan('job:dhanu:new-plan', 'event:job:activate', { activatedAt: t2, supersedeFactIds: ['job:dhanu:old'], source: 'event:job-started' }); // Activates the new job and closes the old employment interval atomically.
assert(world.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT' })[0]?.object === 'company:new', 'activated plan becomes current employment'); // Confirms the new employer is now current.
assert(world.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT', asOf: t1 + 1 })[0]?.object === 'company:old', 'historical query returns the old employer before transition'); // Confirms the previous state remains queryable in the past.
assert(world.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT', asOf: t2 })[0]?.object === 'company:new', 'historical query returns the new employer at transition'); // Confirms the new state begins at its valid-from timestamp.
assert(world.history('character:dhanu', 'WORKS_AT').length === 2, 'history retains both old and new employment facts'); // Confirms transitions do not erase historical records.
const saved = TemporalWorldStateEngine.fromJSON(world.toJSON()); // Serializes and restores the world engine as a campaign save would.
assert(saved.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT' })[0]?.object === 'company:new', 'current state survives JSON persistence'); // Confirms current truth survives save and load.
assert(saved.rollbackEvent('event:job:activate'), 'activation event can be rolled back'); // Rewinds the transition without deleting the audit record.
assert(saved.query({ subjectId: 'character:dhanu', predicate: 'WORKS_AT' })[0]?.object === 'company:old', 'rollback restores the previous current employer'); // Confirms rollback replays the remaining event history.
assert(saved.query({ includePlanned: true }).some(fact => fact.id === 'job:dhanu:new-plan' && fact.status === 'planned'), 'rollback restores the original pending plan'); // Confirms rollback restores the state before activation.
world.disputeFact('job:dhanu:old', 'event:job:dispute', 'source:conflicting-document', 'A conflicting document needs review.', t2 + 1); // Marks a claim disputed without deleting its history.
assert(world.query({ includeDisputed: true }).some(fact => fact.id === 'job:dhanu:old'), 'disputed facts remain inspectable when explicitly requested'); // Confirms disputed claims can be audited.
assert(!world.query().some(fact => fact.id === 'job:dhanu:old'), 'disputed facts are not injected as ordinary current truth'); // Confirms uncertain claims do not silently enter normal prompt context.
const prompt = saved.renderCurrentState(['character:dhanu']); // Renders current state restricted to an explicitly allowed subject.
assert(prompt.includes('company:old') && !prompt.includes('company:new'), 'prompt renderer includes only allowed current subject facts'); // Confirms prompt output reflects restored state and subject filtering.
console.log('All v3.2 temporal world-state tests passed.'); // Reports successful completion of this standalone test suite.
