const test = require('node:test');
const assert = require('node:assert/strict');

const {
  evaluateRetrievalCase,
  evaluateRetrievalSet,
} = require('../dist/retrievalEvaluation.js');

test('binary ranking metrics identify the first relevant result and missed items', () => {
  const result = evaluateRetrievalCase({
    queryId: 'hotel-memory',
    retrievedIds: ['wrong-a', 'event-12', 'wrong-b', 'event-13'],
    relevantIds: ['event-12', 'event-13'],
  }, 4);

  assert.equal(result.firstRelevantRank, 2);
  assert.equal(result.reciprocalRank, 0.5);
  assert.equal(result.precisionAtK, 0.5);
  assert.equal(result.recallAtK, 1);
  assert.deepEqual(result.missedRelevantIds, []);
  assert.deepEqual(result.unexpectedTopIds, ['wrong-a', 'wrong-b']);
});

test('graded nDCG rewards a highly relevant result near the top', () => {
  const result = evaluateRetrievalCase({
    queryId: 'graded-query',
    retrievedIds: ['minor', 'major', 'irrelevant'],
    relevantIds: ['major', 'minor'],
    gradedRelevance: { major: 3, minor: 1, irrelevant: 0 },
  }, 3);

  assert.ok(result.ndcgAtK > 0 && result.ndcgAtK < 1);
  assert.equal(result.firstRelevantRank, 1);
});

test('duplicate result IDs do not inflate precision or recall', () => {
  const result = evaluateRetrievalCase({
    queryId: 'duplicate-query',
    retrievedIds: ['event-a', 'event-a', 'event-b'],
    relevantIds: ['event-a', 'event-b'],
  }, 2);

  assert.equal(result.retrievedCount, 2);
  assert.equal(result.relevantRetrievedAtK, 2);
  assert.equal(result.recallAtK, 1);
});

test('set evaluation returns macro averages and supports an empty fixture set', () => {
  const summary = evaluateRetrievalSet([
    { queryId: 'q1', retrievedIds: ['a'], relevantIds: ['a'] },
    { queryId: 'q2', retrievedIds: ['x'], relevantIds: ['b'] },
  ], 1);

  assert.equal(summary.caseCount, 2);
  assert.equal(summary.meanRecallAtK, 0.5);
  assert.equal(summary.meanReciprocalRank, 0.5);
  assert.equal(evaluateRetrievalSet([], 5).meanNdcgAtK, 0);
});

test('invalid evaluation parameters fail explicitly', () => {
  assert.throws(() => evaluateRetrievalCase({
    queryId: 'bad-k',
    retrievedIds: [],
    relevantIds: [],
  }, 0), /positive integer/);
});
