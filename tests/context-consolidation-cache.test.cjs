const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

function ingestDuplicate(engine, id, createdAt) {
  return engine.ingest({
    id,
    sourceType: 'manual',
    kind: 'event',
    reviewStatus: 'accepted',
    access: { visibility: 'public' },
    segmentRecords: false,
    createdAt,
    text: 'The Dawnbreaker expedition was confirmed at the northern archive.',
  });
}

function buildContext(engine) {
  return engine.buildContext('Dawnbreaker expedition', {
    maxItems: 10,
    maxEpisodes: 0,
    includeEpisodes: false,
    includeTimelineContext: false,
    tokenBudget: 1200,
    session: false,
  });
}

test('context duplicate lookups remain detached and refresh on ledger mutations', () => {
  const engine = new RoleplayMemoryEngine();
  ingestDuplicate(engine, 'source:archive-a', 100);
  ingestDuplicate(engine, 'source:archive-b', 200);
  ingestDuplicate(engine, 'source:archive-c', 300);

  const first = buildContext(engine);
  assert.equal(first.items.length, 1, 'three exact duplicate sources share one context representative');
  assert.equal(first.items[0].sourceRefs.length, 3, 'the context retains all three source references');

  const publicResult = engine.consolidate();
  assert.equal(publicResult.exactClusters.length, 1);
  publicResult.exactClusters[0].memberRecordIds.pop();
  publicResult.exactClusters[0].sourceRefs.pop();

  const afterExternalMutation = buildContext(engine);
  assert.equal(afterExternalMutation.items.length, 1);
  assert.equal(afterExternalMutation.items[0].sourceRefs.length, 3, 'mutating the public detached result cannot corrupt internal context lookups');

  ingestDuplicate(engine, 'source:archive-d', 400);
  const afterInsert = buildContext(engine);
  assert.equal(afterInsert.items[0].sourceRefs.length, 4, 'ingestion invalidates and rebuilds duplicate lookup maps');

  assert.deepEqual(engine.removeSource('source:archive-b').length, 1);
  const afterRemoval = buildContext(engine);
  assert.equal(afterRemoval.items[0].sourceRefs.length, 3, 'source removal invalidates and rebuilds duplicate lookup maps');

  const restored = RoleplayMemoryEngine.fromJSON(engine.toJSON());
  const afterRestore = buildContext(restored);
  assert.equal(afterRestore.items[0].sourceRefs.length, 3, 'snapshot restoration rebuilds the derived lookup cache from source records');
});
