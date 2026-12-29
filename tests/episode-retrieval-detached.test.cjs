const test = require('node:test');
const assert = require('node:assert/strict');
const { EpisodicMemoryStore } = require('../dist/episodicMemory.js');

test('episode search clones only returned records and never exposes ledger state', () => {
  const store = new EpisodicMemoryStore();
  for (let index = 0; index < 80; index++) {
    store.record({
      id: `episode:archive:${index}`,
      kind: 'journey',
      title: `Dawnbreaker expedition archive event ${index}`,
      purpose: 'verify the northern expedition archive',
      occasion: index % 2 === 0 ? 'supply inventory' : 'witness review',
      participants: ['character:nadia'],
      startTime: 1_800_000_000_000 + index * 1000,
      status: 'completed',
      reviewStatus: index % 17 === 0 ? 'candidate' : 'accepted',
      access: { visibility: 'public' },
      confidence: 1,
      tags: ['Dawnbreaker', 'expedition', 'archive'],
      sourceRefs: [`source:${index}`],
      sourceMemoryIds: [`memory:${index}`],
      createdAt: 1_800_000_000_000 + index,
    });
  }

  const options = {
    query: 'Dawnbreaker expedition archive',
    perspectiveCharacterIds: ['character:nadia'],
    strictKnowledge: true,
    limit: 7,
  };
  const first = store.search(options);
  assert.equal(first.length, 7);
  assert.ok(first.every(hit => hit.episode.reviewStatus === 'accepted'));
  const firstIds = first.map(hit => hit.episode.id);

  first[0].episode.title = 'mutated caller copy';
  first[0].episode.tags.push('caller-only-tag');
  first[0].episode.sourceRefs.pop();
  first[0].matchedFields.push('caller-only-field');

  const second = store.search(options);
  assert.deepEqual(second.map(hit => hit.episode.id), firstIds, 'ranking and deterministic ordering are unchanged');
  assert.notEqual(second[0].episode.title, 'mutated caller copy');
  assert.equal(second[0].episode.tags.includes('caller-only-tag'), false);
  assert.equal(second[0].episode.sourceRefs.length, 1);
  assert.equal(second[0].matchedFields.includes('caller-only-field'), false);
});
