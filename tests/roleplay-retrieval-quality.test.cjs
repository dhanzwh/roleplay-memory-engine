const test = require('node:test');
const assert = require('node:assert/strict');

const { LorebookSearch } = require('../dist/lorebookSearch.js');
const { EpisodicMemoryStore } = require('../dist/episodicMemory.js');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

function recallAt(hits, expectedId, k = 3) {
  return hits.slice(0, k).some(hit => hit.id === expectedId);
}

test('labelled Indonesian-English code-switching queries retrieve the intended family and company facts', () => {
  const search = new LorebookSearch();
  search.addMany([
    {
      id: 'family:toy-train',
      title: 'Dhanendra and the toy train',
      text: 'Abang Dhanendra meminta baterai AA untuk toy train. Mbak Siti mengambil obeng kecil dan gunting dari laci dapur.',
      keys: ['Dhanendra', 'Abang Dhanendra', 'baterai AA', 'toy train'],
    },
    {
      id: 'family:birthday',
      title: 'Dhanendra birthday',
      text: 'Perayaan ulang tahun Dhanendra berlangsung bersama keluarga di rumah.',
      keys: ['Dhanendra', 'ulang tahun', 'birthday'],
    },
    {
      id: 'company:board',
      title: 'Dan and the board',
      text: 'Dan is the CEO and Founder. The board approved the annual company strategy.',
      keys: ['Dan', 'CEO', 'Founder', 'board'],
    },
    {
      id: 'unrelated:travel',
      title: 'Weekend travel',
      text: 'The family planned a weekend trip to the mountain village.',
      keys: ['weekend', 'travel'],
    },
  ]);

  const cases = [
    { query: 'Dhanendra baterai AA toy train obeng', expected: 'family:toy-train' },
    { query: 'ulang tahun Dhanendra birthday celebration', expected: 'family:birthday' },
    { query: 'Dan CEO Founder company board strategy', expected: 'company:board' },
  ];
  const results = cases.map(item => ({
    ...item,
    hits: search.search(item.query, { session: false, limit: 5 }),
  }));

  for (const result of results) {
    assert.ok(result.hits.length > 0, `query returned candidates: ${result.query}`);
    assert.ok(recallAt(result.hits, result.expected), `expected labelled fact in top 3 for: ${result.query}`);
  }
  assert.equal(results[0].hits[0].id, 'family:toy-train');
  assert.equal(results[1].hits[0].id, 'family:birthday');
  assert.equal(results[2].hits[0].id, 'company:board');
});

test('labelled paraphrase variants retain top-three recall without changing ranking weights', () => {
  const search = new LorebookSearch();
  search.addMany([
    {
      id: 'family:toy-train',
      title: 'Dhanendra and the toy train',
      text: 'Abang Dhanendra meminta baterai AA untuk kereta mainan (toy train). Mbak Siti mengambil obeng kecil dan gunting dari laci dapur.',
      keys: ['Dhanendra', 'Abang Dhanendra', 'baterai AA', 'kereta mainan', 'toy train', 'obeng kecil'],
    },
    {
      id: 'company:board',
      title: 'Dan and the board',
      text: 'Dan is the CEO and Founder, the chief executive and company founder. The board approved the annual company strategy.',
      keys: ['Dan', 'CEO', 'Founder', 'chief executive', 'pendiri', 'board', 'strategy'],
    },
    {
      id: 'family:birthday',
      title: 'Dhanendra birthday',
      text: 'Perayaan ulang tahun Dhanendra berlangsung bersama keluarga di rumah.',
      keys: ['Dhanendra', 'ulang tahun', 'birthday'],
    },
    {
      id: 'unrelated:travel',
      title: 'Weekend travel',
      text: 'The family planned a weekend trip to the mountain village.',
      keys: ['weekend', 'travel'],
    },
  ]);

  const cases = [
    { query: 'Dhanendra cari baterai AA untuk kereta mainan', expected: 'family:toy-train' },
    { query: 'Mbak Siti mengambil obeng kecil dari laci dapur', expected: 'family:toy-train' },
    { query: 'Dan sebagai CEO dan pendiri perusahaan', expected: 'company:board' },
    { query: 'the board approves the company strategy', expected: 'company:board' },
    { query: 'ulang tahun Dhanendra bersama keluarga', expected: 'family:birthday' },
  ];

  for (const item of cases) {
    const hits = search.search(item.query, { session: false, limit: 5 });
    assert.ok(recallAt(hits, item.expected, 3), `labelled paraphrase should recall ${item.expected} in top 3: ${item.query}`);
  }
});

test('strict NPC knowledge keeps private code-switched facts out of another character retrieval', () => {
  const engine = new RoleplayMemoryEngine();
  engine.ingest({
    id: 'source:private-family',
    sourceType: 'manual',
    kind: 'fact',
    reviewStatus: 'accepted',
    access: { visibility: 'private', knownBy: ['character:dan'] },
    segmentRecords: false,
    text: 'Abang Dhanendra is building a toy train and needs baterai AA.',
  });
  engine.ingest({
    id: 'source:public-company',
    sourceType: 'manual',
    kind: 'fact',
    reviewStatus: 'accepted',
    access: { visibility: 'public' },
    segmentRecords: false,
    text: 'Dan is the CEO and Founder of the company.',
  });

  const hits = engine.search('Dhanendra baterai AA toy train CEO Founder', {
    strictKnowledge: true,
    perspectiveCharacterIds: ['character:employee'],
    limit: 10,
  });

  assert.ok(hits.every(hit => hit.memory.sourceId !== 'source:private-family'));
  assert.ok(hits.some(hit => hit.memory.sourceId === 'source:public-company'));
});

test('temporal retrieval keeps same-place events inside the exact requested story-day window', () => {
  const episodes = new EpisodicMemoryStore();
  episodes.record({
    id: 'episode:today',
    kind: 'visit',
    title: 'Family dinner at Kyoto today',
    placeId: 'place:kyoto',
    participants: ['character:dan'],
    startTime: 50,
    status: 'completed',
    reviewStatus: 'accepted',
    sourceMemoryIds: [],
    sourceRefs: ['source:today'],
    createdAt: 50,
  });
  episodes.record({
    id: 'episode:tomorrow',
    kind: 'visit',
    title: 'Family breakfast at Kyoto tomorrow',
    placeId: 'place:kyoto',
    participants: ['character:dan'],
    startTime: 150,
    status: 'completed',
    reviewStatus: 'accepted',
    sourceMemoryIds: [],
    sourceRefs: ['source:tomorrow'],
    createdAt: 150,
  });

  const hits = episodes.search({
    query: 'family Kyoto',
    placeId: 'place:kyoto',
    storyTimeRanges: [{ date: '2026-12-30', startInclusive: 0, endExclusive: 100 }],
    strictKnowledge: false,
  });

  assert.deepEqual(hits.map(hit => hit.episode.id), ['episode:today']);
});

test('repeated visits remain distinct and occasion-specific retrieval does not collapse them', () => {
  const episodes = new EpisodicMemoryStore();
  episodes.record({
    id: 'episode:honeymoon',
    kind: 'visit',
    title: 'Family honeymoon at Kyoto',
    placeId: 'place:kyoto',
    purpose: 'honeymoon',
    occasion: 'honeymoon',
    participants: ['character:dan', 'character:spouse'],
    status: 'completed',
    reviewStatus: 'accepted',
    sourceMemoryIds: [],
    sourceRefs: ['source:honeymoon'],
    createdAt: 100,
  });
  episodes.record({
    id: 'episode:birthday',
    kind: 'visit',
    title: 'Dhanendra birthday trip at Kyoto',
    placeId: 'place:kyoto',
    purpose: 'family birthday',
    occasion: 'birthday',
    participants: ['character:dan', 'character:dhanendra'],
    status: 'completed',
    reviewStatus: 'accepted',
    sourceMemoryIds: [],
    sourceRefs: ['source:birthday'],
    createdAt: 200,
  });

  const honeymoon = episodes.search({ query: 'honeymoon Kyoto', placeId: 'place:kyoto', strictKnowledge: false });
  const birthday = episodes.search({ query: 'birthday Kyoto', placeId: 'place:kyoto', strictKnowledge: false });

  assert.deepEqual(honeymoon.map(hit => hit.episode.id), ['episode:honeymoon']);
  assert.deepEqual(birthday.map(hit => hit.episode.id), ['episode:birthday']);
});
