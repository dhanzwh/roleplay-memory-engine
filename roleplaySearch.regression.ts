import { parsePlannedDates, parseTimeRefs, dayNum, estimateTokens, splitLorebook } from './scene';
import { LorebookSearch } from './lorebookSearch';
import { planContext } from './contextPlanner';
import { analyze } from './lang';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
}
function equal<T>(actual: T, expected: T, message: string): void {
  assert(actual === expected, `${message}; expected ${String(expected)}, got ${String(actual)}`);
}

const storyNow = dayNum(2024, 12, 26)!;
const plannedId = 'Nadia berencana pergi liburan pada 25 December 2025.';
const plannedEn = 'Nadia plans to go on vacation on 25 December 2025.';
equal(parsePlannedDates(plannedId).length, 1, 'Indonesian planning date is separately detected');
equal(parsePlannedDates(plannedEn).length, 1, 'English planning date is separately detected');
equal(parseTimeRefs(plannedId, storyNow).length, 0, 'planned date is not a past/event time reference');
equal(parseTimeRefs(plannedEn, storyNow).length, 0, 'planned date is not a past/event time reference');
equal(parseTimeRefs('Apa yang terjadi pada 20 Desember 2024?', storyNow).length, 1, 'ordinary historical date remains searchable');

const pathological = `Minggu, 26 Desember 2024 | JW Marriott Medan, Grand Hall\n${'Kalimat sangat panjang tanpa tanda baca '.repeat(300)}`;
const chunks = splitLorebook(pathological, { targetTokens: 220, maxTokens: 320 });
assert(chunks.length > 1, 'pathological prose is split into multiple chunks');
assert(chunks.every((c) => estimateTokens(c.text) <= 320), 'no chunk exceeds configured max token estimate');
assert(chunks.every((c) => c.text.includes('Minggu, 26 Desember 2024 | JW Marriott Medan, Grand Hall')), 'scene header is retained on each chunk');

const explicitSwears = ['fuck', 'shit', 'bitch', 'dick', 'kontol', 'memek', 'anjing', 'bangsat'];
const tokenSet = new Set(analyze(explicitSwears.join(' '), { variants: false }).map((t) => t.s));
for (const word of explicitSwears) assert(tokenSet.has(word), `explicit term ${word} is tokenized, not filtered`);

const engine = new LorebookSearch();
engine.add({ id: 'summary-m1', source: 'm1', text: 'Minggu, 26 Desember 2024 | Bali\nNadia menyusun rencana perjalanan dan membahas anggaran liburan.' });
const hugeNewest = { id: 'm1', role: 'assistant' as const, text: 'Nadia berangkat. '.repeat(2500) };
const partialPlan = planContext(engine, {
  maxContextTokens: 1400,
  maxOutputTokens: 100,
  loreShare: 0.2,
  query: 'Nadia travel plan',
  messages: [hugeNewest],
  countTokens: (s) => Math.ceil(s.length / 4),
  truncateNewest: true,
});
equal(partialPlan.history.length, 1, 'oversized newest message is partially retained');
assert(partialPlan.history[0].text.length < hugeNewest.text.length, 'retained message is truncated to fit');
assert(!partialPlan.memories.some((m) => m.id === 'summary-m1'), 'summary of partial newest message is excluded');
assert(partialPlan.budget.loreUsed + partialPlan.budget.historyUsed <= partialPlan.budget.usable, 'context remains inside the usable budget');
equal(partialPlan.budget.tokenCountEstimated, false, 'custom tokenizer is reported as exact-count mode');

const characterPlan = planContext(engine, {
  maxContextTokens: 12000,
  maxOutputTokens: 500,
  loreShare: 0.5,
  query: 'What does Nadia want?',
  messages: [{ role: 'assistant', text: 'Nadia sedang menyiapkan perjalanan.' }],
  characters: [
    { id: 'nadia', name: 'Nadia', aliases: ['Nad'], age: 24, role: 'Diplomatic aide', description: 'Careful negotiator.' },
    { id: 'raka', name: 'Raka', age: 27, role: 'Pilot' },
  ],
  countTokens: (s) => Math.ceil(s.length / 4),
});
equal(characterPlan.characters[0]?.name, 'Nadia', 'active character profile is selected');
assert(characterPlan.loreText.indexOf('[Character profile: Nadia]') < characterPlan.loreText.indexOf('Minggu, 26 Desember 2024'), 'character profile precedes event memories');
assert(characterPlan.budget.loreUsed <= characterPlan.budget.loreBudget, 'profile + memory block respects lore budget');

console.log('All roleplay-search regression tests passed.');
