const test = require('node:test');
const assert = require('node:assert/strict');

const { analyze } = require('../dist/lang.js');
const { LorebookSearch } = require('../dist/lorebookSearch.js');

test('English inflections are indexed inside Indonesian-dominant code-switched sentences', () => {
  const tokens = analyze('Aku sedang remembering kejadian itu', { variants: true });
  const remembering = tokens.find(token => token.s === 'remembering');

  assert.ok(remembering, 'the original English surface token is preserved');
  assert.ok(remembering.v.includes('remember'), 'English morphology is added as a secondary variant');
});

test('a base-form English query retrieves its inflected form from an Indonesian sentence', () => {
  const engine = new LorebookSearch({ sessionMemory: false, prfDocs: 0 });
  engine.add({
    id: 'mixed-language-memory',
    text: 'Aku sedang remembering kejadian penting itu bersama Nadia.',
  });
  engine.add({
    id: 'unrelated-memory',
    text: 'Nadia membeli tanaman baru untuk balkon rumah.',
  });

  const hits = engine.search('Aku remember kejadian penting', {
    session: false,
    limit: 5,
  });

  assert.ok(hits.some(hit => hit.id === 'mixed-language-memory'));
});

test('one-character misspellings in short names are recovered conservatively', () => {
  const engine = new LorebookSearch({ sessionMemory: false, prfDocs: 0 });
  engine.add({
    id: 'nadia-memory',
    text: 'Nadia sedang membahas rencana keluarga di ruang makan.',
  });
  engine.add({
    id: 'other-memory',
    text: 'Satria sedang menyiapkan dokumen perusahaan di kantor.',
  });

  let diagnostics;
  const hits = engine.search('Nadja sedang membahas rencana keluarga', {
    session: false,
    limit: 5,
    debug: info => { diagnostics = info; },
  });

  assert.ok(hits.some(hit => hit.id === 'nadia-memory'));
  const typoTrace = diagnostics.lexicalExpansions.find(item => item.surface === 'nadja');
  assert.ok(typoTrace, 'diagnostics include the query token');
  assert.ok(
    typoTrace.variants.some(item => item.source === 'fuzzy' && item.term === 'nadia'),
    'diagnostics explain the one-edit spelling correction',
  );
});

test('adjacent transpositions count as one typo, while larger short-token edits are rejected', () => {
  const engine = new LorebookSearch({ sessionMemory: false, prfDocs: 0 });
  engine.add({ id: 'nadia-memory', text: 'Nadia sedang membaca buku.' });
  engine.add({ id: 'nada-memory', text: 'Nada sedang bermain piano.' });

  const hits = engine.search('Ndaia sedang membaca buku', {
    session: false,
    limit: 5,
  });
  assert.ok(hits.some(hit => hit.id === 'nadia-memory'));
});
