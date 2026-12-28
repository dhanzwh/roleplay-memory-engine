const test = require('node:test');
const assert = require('node:assert/strict');

const { LorebookSearch } = require('../dist/lorebookSearch.js');
const { searchRoleplayHybrid, searchCatalogBM25F, reciprocalRankFusion } = require('../dist/hybridRetrieval.js');

test('hybrid reranking reuses query evidence without changing deterministic feature output', () => {
  const engine = new LorebookSearch();
  engine.add({
    id: 'memory-nadia-bali',
    source: 'synthetic-fixture',
    kind: 'entry',
    text: 'Nadia plans a Bali visit with her family. The trip is still only a plan.',
  });

  const catalog = {
    characters: [{
      id: 'nadia',
      name: 'Nadia',
      aliases: ['Nad'],
      role: 'Diplomatic aide',
      relationships: [],
      facts: ['Plans a Bali visit'],
      source: 'synthetic fixture',
      confidence: 1,
    }],
    assets: [],
    warnings: [],
    stats: { characters: 1, assets: 0, bytes: 0, lines: 1 },
  };

  const bm25First = searchCatalogBM25F(catalog, 'Nadia plans a Bali visit', { limit: 10 });
  const bm25Second = searchCatalogBM25F(catalog, 'Nadia plans a Bali visit', { limit: 10 });
  assert.equal(bm25First[0]?.id, 'nadia');
  assert.deepEqual(bm25First, bm25Second);
  assert.ok(bm25First[0].matchedFields.includes('name'));

  const options = { limit: 5, pool: 10, rerankPool: 10, rankerMode: 'heuristic' };
  const first = searchRoleplayHybrid(engine, catalog, 'Nadia plans a Bali visit', options);
  const second = searchRoleplayHybrid(engine, catalog, 'Nadia plans a Bali visit', options);

  assert.equal(first.hits.length, 1);
  assert.equal(first.hits[0].id, 'memory-nadia-bali');
  assert.equal(first.hits[0].ranking.features.exactQueryPhrase, 1);
  assert.ok(first.hits[0].ranking.features.structuredEntity > 0);
  assert.deepEqual(first.hits[0].ranking.features, second.hits[0].ranking.features);
  assert.equal(first.hits[0].score, second.hits[0].score);
});

test('reciprocal rank fusion preserves the earliest-ranked item without rank-map rescans', () => {
  const fused = reciprocalRankFusion([
    { name: 'primary', items: [{ id: 'a', label: 'primary-a' }, { id: 'b', label: 'primary-b' }, { id: 'c', label: 'primary-c' }] },
    { name: 'secondary', items: [{ id: 'c', label: 'secondary-c' }, { id: 'a', label: 'secondary-a' }, { id: 'b', label: 'secondary-b' }] },
  ]);

  assert.deepEqual(fused.map(item => item.id), ['a', 'c', 'b']);
  assert.equal(fused.find(item => item.id === 'a').item.label, 'primary-a');
  assert.equal(fused.find(item => item.id === 'c').item.label, 'secondary-c');
  assert.deepEqual(fused.find(item => item.id === 'c').ranks, { primary: 3, secondary: 1 });
});
