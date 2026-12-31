import test from 'node:test';
import assert from 'node:assert/strict';
import { RoleplayMemoryEngine } from './roleplayMemoryEngine';

test('external dense hits join BM25F only after the engine applies its knowledge allowlist', () => {
  const engine = new RoleplayMemoryEngine();
  const imported = engine.importLorebookChunks('lorebook:immutable', [
    { id: 'public', title: 'Secret garden meeting', text: 'Nadia met Dhanu in the garden.', order: 1, knowledge: { visibility: 'public' } },
    { id: 'private', title: 'Private diary', text: 'Dhanu privately wrote about the garden.', order: 2,
      knowledge: { visibility: 'private', knownBy: ['character:dhanu'] } },
  ]);
  const publicId = imported.records.find(record => record.text.includes('Nadia met Dhanu'))!.id;
  const privateId = imported.records.find(record => record.text.includes('Dhanu privately'))!.id;
  const unrestricted = engine.searchWithExternalSemantic('unmatched phrase', [
    { id: publicId, score: 0.99 },
    { id: privateId, score: 1.0 },
    { id: 'unknown', score: 1.0 },
  ]);
  assert.deepEqual(unrestricted.map(hit => hit.id), [privateId, publicId]);

  const npcView = engine.searchWithExternalSemantic('unmatched phrase', [
    { id: publicId, score: 0.99 },
    { id: privateId, score: 1.0 },
  ], { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] });
  assert.deepEqual(npcView.map(hit => hit.id), [publicId]);
});

test('external dense hits obey explicit country identity locks', () => {
  const engine = new RoleplayMemoryEngine();
  const imported = engine.importLorebookChunks('lorebook:immutable', [
    { id: 'sweden', title: 'Sweden visit', text: 'A trip to Sweden.', order: 1 },
    { id: 'switzerland', title: 'Switzerland visit', text: 'A trip to Switzerland.', order: 2 },
  ]);
  const swedenId = imported.records.find(record => record.title?.includes('Sweden'))!.id;
  const switzerlandId = imported.records.find(record => record.title?.includes('Switzerland'))!.id;
  const hits = engine.searchWithExternalSemantic('Sweden', [
    { id: switzerlandId, score: 1.0 },
    { id: swedenId, score: 0.9 },
  ]);
  assert.deepEqual(hits.map(hit => hit.id), [swedenId]);
});
