import test from 'node:test';
import assert from 'node:assert/strict';
import { RoleplayMemoryEngine } from './roleplayMemoryEngine';

test('manual lorebook metadata edits are validated, searchable and never rewrite source prose', () => {
  const engine = new RoleplayMemoryEngine();
  const imported = engine.importLorebookChunks('lorebook:immutable', [
    { id: 'event-1', title: 'Old title', text: 'Participants: Nadia\nDate: 05/05/2026\nThe original source paragraph remains untouched.', order: 1 },
  ]);
  const record = imported.records[0];
  const originalSource = record.sourceText;
  const originalText = record.text;
  const updated = engine.updateLorebookStructure(record.id, {
    title: 'Nadia visits Surakarta',
    category: 'event',
    isoDate: '2026-05-05',
    location: 'Surakarta',
    participants: ['Nadia', 'Dhanu'],
    fields: [{ key: 'Outcome', value: 'They reconciled.' }],
    searchTags: ['family-reunion'],
  });
  assert.equal(updated.sourceText, originalSource);
  assert.equal(updated.text, originalText);
  assert.equal(updated.lorebookStructure?.location, 'Surakarta');
  assert.equal(updated.lorebookStructure?.reviewedBy, 'user');
  assert.ok(updated.lorebookStructure?.reviewedAt);
  assert.ok(updated.tags.includes('place:Surakarta'));
  assert.ok(updated.tags.includes('character:Dhanu'));
  assert.ok(updated.tags.includes('field:Outcome'));
  assert.ok(updated.tags.includes('family-reunion'));
  assert.equal(engine.get(record.id)?.lorebookStructure?.title, 'Nadia visits Surakarta');
});

test('metadata editor rejects invalid dates and non-lorebook memory records', () => {
  const engine = new RoleplayMemoryEngine();
  const imported = engine.importLorebookChunks('lorebook:immutable', [
    { id: 'event-2', title: 'Event', text: 'An event happened.', order: 1 },
  ]);
  assert.throws(() => engine.updateLorebookStructure(imported.records[0].id, { isoDate: '05-05-2026' }), /YYYY-MM-DD/);
  assert.throws(() => engine.updateLorebookStructure('missing-record', { title: 'Nope' }), /Only imported immutable lorebook entries/);
});
