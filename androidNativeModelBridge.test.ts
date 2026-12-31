import test from 'node:test';
import assert from 'node:assert/strict';
import { createAndroidNativeModelBridge } from './androidNativeModelBridge';

test('native bridge checks model availability and validates embedding/reranker responses', async () => {
  const calls: string[] = [];
  const bridge = createAndroidNativeModelBridge('http://127.0.0.1:43120/', async (url, init) => {
    calls.push(url);
    if (url.endsWith('/health')) return new Response(JSON.stringify({
      success: true, embeddingGemmaInstalled: true, qwenRerankerInstalled: false,
    }), { status: 200 });
    if (url.endsWith('/embedding')) return new Response(JSON.stringify({ success: true, embedding: [0.1, 0.2, 0.3] }), { status: 200 });
    return new Response(JSON.stringify({ success: true, score: 0.87 }), { status: 200 });
  });
  assert.deepEqual(await bridge.health(), { success: true, embeddingGemmaInstalled: true, qwenRerankerInstalled: false });
  assert.deepEqual(await bridge.embedQuery('query'), [0.1, 0.2, 0.3]);
  assert.deepEqual(await bridge.embedDocument('document'), [0.1, 0.2, 0.3]);
  assert.equal(await bridge.score('query', 'document'), 0.87);
  assert.equal(calls.length, 4);
});

test('native bridge rejects invalid base URLs, unavailable models, and malformed vectors', async () => {
  assert.throws(() => createAndroidNativeModelBridge('file:///tmp/model'), /HTTP\(S\)/);
  const unavailable = createAndroidNativeModelBridge('http://127.0.0.1:43120', async () =>
    new Response(JSON.stringify({ success: false, error: 'EmbeddingGemma 2 is not installed.' }), { status: 503 }));
  await assert.rejects(unavailable.embedQuery('query'), /not installed/);
  const malformed = createAndroidNativeModelBridge('http://127.0.0.1:43120', async () =>
    new Response(JSON.stringify({ success: true, embedding: [1, 'bad'] }), { status: 200 }));
  await assert.rejects(malformed.embedQuery('query'), /invalid embedding/);
});
