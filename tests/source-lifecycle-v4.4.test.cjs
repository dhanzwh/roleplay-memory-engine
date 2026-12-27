const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

test('source lifecycle replaces and removes only the exact source message', () => {
  const engine = new RoleplayMemoryEngine();
  const first = engine.ingest({
    id: 'turn:user:stable-1',
    sourceType: 'user-turn',
    text: '*I sit down.* "Bunda, aku sudah sampai."',
    reviewStatus: 'candidate',
  });
  assert.equal(first.records.length, 2);
  const other = engine.ingest({
    id: 'turn:user:stable-2',
    sourceType: 'user-turn',
    text: 'I ask for breakfast.',
    reviewStatus: 'candidate',
  });
  assert.equal(other.records.length, 1);

  const beforeReplace = engine.currentRevision;
  const replacement = engine.ingest({
    id: 'turn:user:stable-1',
    sourceType: 'user-turn',
    sourceRevision: 'edited-2',
    text: '*I stand up.* "Aku berubah pikiran."',
    reviewStatus: 'candidate',
  });
  assert.equal(replacement.records.length, 2);
  assert.equal(engine.list('turn:user:stable-1').length, 2);
  assert.equal(engine.currentRevision, beforeReplace + 1);

  const beforeRemove = engine.currentRevision;
  const removed = engine.removeSource('turn:user:stable-1');
  assert.equal(removed.length, 2);
  assert.equal(engine.list('turn:user:stable-1').length, 0);
  assert.equal(engine.list('turn:user:stable-2').length, 1);
  assert.equal(engine.currentRevision, beforeRemove + 1);
  assert.deepEqual(engine.removeSource('turn:user:stable-1'), []);
  assert.equal(engine.currentRevision, beforeRemove + 1);
});

test('source removal preserves unrelated episode identity', () => {
  const engine = new RoleplayMemoryEngine();
  engine.recordEpisode({ id: 'episode:visit:1', kind: 'visit', title: 'Breakfast visit', participants: [], status: 'completed', reviewStatus: 'candidate', sourceRefs: ['turn:user:episode-source'] });
  engine.ingest({ id: 'turn:user:episode-source', sourceType: 'user-turn', text: 'We went to the cafe.', episodeId: 'episode:visit:1' });
  const removed = engine.removeSource('turn:user:episode-source');
  assert.equal(removed.length, 1);
  assert.ok(engine.episodes.get('episode:visit:1'));
  assert.deepEqual(engine.episodes.get('episode:visit:1').sourceMemoryIds, []);
});
