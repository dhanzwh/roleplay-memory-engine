import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DenseSemanticIndex,
  OnDeviceDenseRetrieval,
  embeddingGemmaDocumentInput,
  embeddingGemmaQueryInput,
} from './onDeviceDenseRetrieval';

test('EmbeddingGemma inputs use the model-specific asymmetric task prefixes', () => {
  assert.equal(embeddingGemmaQueryInput('  siapa ibu Arkan?  '), 'task: search result | query: siapa ibu Arkan?');
  assert.equal(embeddingGemmaDocumentInput(' Nadia ', ' lorebook text '), 'title: Nadia | text: lorebook text');
  assert.equal(embeddingGemmaDocumentInput(undefined, ' event '), 'title: none | text: event');
});

test('dense index validates vectors and fails closed without an allow-list', () => {
  const index = new DenseSemanticIndex(3);
  index.upsert('a', [1, 0, 0]);
  assert.deepEqual(index.search([1, 0, 0], new Set()), []);
  assert.throws(() => index.upsert('bad', [1, 2]), /expected 3/);
  assert.throws(() => index.upsert('bad', [0, 0, 0]), /zero magnitude/);
  assert.throws(() => index.upsert('bad', [1, Number.NaN, 0]), /non-finite/);
});

test('dense retrieval filters unauthorized memories before ranking and reranks only the shortlist', async () => {
  const index = new DenseSemanticIndex(3);
  const embedding = {
    embedQuery: async () => [1, 0, 0],
    embedDocument: async (_title: string | undefined, text: string) =>
      text.includes('first') ? [1, 0, 0] : [0.8, 0.2, 0],
  };
  const reranker = { score: async (_query: string, document: string) => document.includes('second') ? 0.99 : 0.2 };
  const retrieval = new OnDeviceDenseRetrieval(index, embedding, reranker);
  const docs = [
    { id: 'first', text: 'first memory' },
    { id: 'second', text: 'second memory' },
    { id: 'private', text: 'second private memory' },
  ];
  await retrieval.indexDocuments(docs);
  const results = await retrieval.search('query', new Map(docs.map(doc => [doc.id, doc])), {
    allowedDocumentIds: new Set(['first', 'second']),
    candidateLimit: 10,
    resultLimit: 10,
  });
  assert.deepEqual(results.map(result => result.id), ['second', 'first']);
  assert.equal(results[0].rerankerScore, 0.99);
  assert.ok(results.every(result => result.id !== 'private'));
});

test('dense index removal and source revision bookkeeping remain deterministic', () => {
  const index = new DenseSemanticIndex(2);
  index.upsert('a', [1, 0], 'rev-1');
  index.upsert('b', [0, 1], 'rev-2');
  assert.equal(index.getSourceRevision('a'), 'rev-1');
  assert.deepEqual(index.removeMany(['b', 'missing', 'a']), ['b', 'a']);
  assert.equal(index.size, 0);
});
