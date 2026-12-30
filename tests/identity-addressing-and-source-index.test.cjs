const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');
const { IncrementalMemoryIndex } = require('../dist/incrementalMemoryIndex.js');
const { LorebookSearch } = require('../dist/lorebookSearch.js');
const { planContext } = require('../dist/contextPlanner.js');

test('character prompt profiles keep canonical names primary over role and title labels', () => {
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 4096,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'CEO is joining the board meeting',
    messages: [],
    characters: [{
      id: 'character:dan',
      name: 'Dan',
      role: 'CEO and Founder',
      description: 'A founder who grew up in a rural village.',
    }],
  });

  assert.equal(plan.characters.length, 1);
  assert.equal(plan.characters[0].name, 'Dan');
  assert.match(plan.characters[0].rendered, /Name: Dan/);
  assert.match(plan.characters[0].rendered, /canonical personal name and the default way to refer to or address them/);
  assert.match(plan.characters[0].rendered, /role\/title is descriptive status, not a replacement name/i);
  assert.match(plan.characters[0].rendered, /do not use it as a repetitive stock vocative/);
});

test('incremental memory index keeps source reverse lookups correct across moves, removals, and restore', () => {
  const engine = new RoleplayMemoryEngine();
  const record = engine.ingest({
    id: 'source:alpha',
    sourceType: 'user-turn',
    text: 'Dan founded the company.',
    reviewStatus: 'accepted',
  }).records[0];

  const moved = { ...record, sourceId: 'source:beta' };
  const moveResult = engine.index.syncSource('source:beta', [moved]);
  assert.deepEqual(moveResult.updated, [record.id]);
  assert.equal(engine.index.listRecords('source:alpha').length, 0);
  assert.deepEqual(engine.index.listRecords('source:beta').map(item => item.id), [record.id]);

  const snapshot = engine.index.snapshot();
  const restored = IncrementalMemoryIndex.fromSnapshot(snapshot, [moved]);
  assert.deepEqual(restored.listRecords('source:beta').map(item => item.id), [record.id]);

  const removal = restored.syncSource('source:beta', []);
  assert.deepEqual(removal.removed, [record.id]);
  assert.equal(restored.listRecords('source:beta').length, 0);
  assert.equal(restored.listRecords('source:alpha').length, 0);
});
