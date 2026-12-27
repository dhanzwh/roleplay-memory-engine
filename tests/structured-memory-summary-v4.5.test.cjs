const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeStructuredMemorySummary,
  parseStructuredMemorySummary,
  renderStructuredMemorySummaryMarkdown,
  groupMemoryRecordsByKind,
} = require('../dist/memorySummary.js');

test('normalizes structured sections and supplies conservative provenance defaults', () => {
  const result = normalizeStructuredMemorySummary({
    title: 'Nadia & Dhanendra',
    sections: [{ category: 'relationships', items: [{ text: 'They are married.' }] }],
  }, 'bubble-17');
  assert.equal(result.sections[0].category, 'relationships');
  assert.equal(result.sections[0].items[0].reviewStatus, 'candidate');
  assert.deepEqual(result.sections[0].items[0].sourceRefs, ['bubble-17']);
});

test('bounds malformed or oversized model structures and ignores empty entries', () => {
  const result = normalizeStructuredMemorySummary({
    sections: [{ category: 'not-a-category', title: '', items: ['', { text: '  ' }, { text: 'kept' }] }],
  }, 'source-x');
  assert.equal(result.sections.length, 1);
  assert.equal(result.sections[0].category, 'other');
  assert.equal(result.sections[0].items.length, 1);
});

test('parses fenced JSON and preserves malformed output as a candidate note', () => {
  const parsed = parseStructuredMemorySummary('```json\n{"sections":[{"category":"events","items":["Arrived home."]}]}\n```', 'src');
  assert.equal(parsed.sections[0].category, 'events');
  const fallback = parseStructuredMemorySummary('plain legacy summary', 'src');
  assert.equal(fallback.sections[0].items[0].text, 'plain legacy summary');
  assert.equal(fallback.sections[0].items[0].reviewStatus, 'candidate');
  const empty = parseStructuredMemorySummary('{"sections":[]}', 'src');
  assert.equal(empty.sections[0].items[0].text, '{"sections":[]}');
});

test('renders grouped Markdown with status, evidence, and source references', () => {
  const summary = normalizeStructuredMemorySummary({
    title: 'Evening',
    sections: [{ category: 'events', items: [{ text: 'They arrived.', reviewStatus: 'accepted', evidenceClass: 'narration', sourceRefs: ['turn-1'] }] }],
  }, 'src');
  const markdown = renderStructuredMemorySummaryMarkdown(summary);
  assert.match(markdown, /### Events & actions/);
  assert.match(markdown, /accepted · narration · source: turn-1/);
});

test('groups records by both kind and review status without merging epistemic states', () => {
  const groups = groupMemoryRecordsByKind([
    { kind: 'event', reviewStatus: 'candidate', text: 'A', sourceId: '1' },
    { kind: 'event', reviewStatus: 'accepted', text: 'B', sourceId: '2' },
    { kind: 'event', reviewStatus: 'candidate', text: 'C', sourceId: '3' },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups.find(group => group.reviewStatus === 'candidate').items.length, 2);
});
