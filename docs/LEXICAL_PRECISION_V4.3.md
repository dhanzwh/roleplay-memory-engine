# Lexical Precision v4.3

## Purpose

v4.3 improves lexical recall for the mixed Indonesian/English language used in long-running roleplay without replacing the existing search pipeline. It extends the existing analyzer and fuzzy candidate stage instead of adding a second tokenizer, synonym engine, or entity registry.

The original source token remains indexed. Morphological, slang, synonym, and typo variants are additive retrieval paths with lower weights.

## Changes

### 1. English morphology inside Indonesian sentences

The existing sentence-level language detector remains in place. When a sentence is classified as Indonesian, the analyzer now also adds the existing lightweight English stem variants for each eligible token.

This addresses code-switching such as:

- `Aku sedang remembering kejadian itu.`
- `Dia lagi checking jadwal meeting.`
- `Nadia sudah booking the room.`

For example, `remembering` retains its original surface form and additionally indexes `remember`. It does not replace or rewrite the original text.

Indonesian stemming, slang mappings, function-word handling, and the sentence-level fallback remain the existing implementation. This change does not add a duplicate language analyzer.

### 2. Conservative typo recovery

Trigram postings continue to generate a small candidate set. The final fuzzy decision now uses bounded optimal-string-alignment edit distance, which also recognizes an adjacent character transposition as one edit.

Default policy:

| Token length | Maximum edit distance |
|---|---:|
| 4–8 characters | 1 |
| 9–30 characters | 2 |

The default minimum normalized similarity is now `0.75`, and the fuzzy contribution weight is reduced from `0.70` to `0.45`. At equal similarity, lower-document-frequency candidates are preferred over generic high-frequency tokens.

Examples:
- `Nadja` may recover `Nadia` when the other query evidence supports the same memory.
- `Ndaia` may recover `Nadia` as an adjacent transposition.
- The fuzzy path does not grant character knowledge, resolve canonical identity, or bypass the candidate permission filter.

Fuzzy matching is a retrieval aid, not proof that two names refer to the same person. Character identity and explicit aliases remain the responsibility of `entityResolution.ts`.

### 3. Query expansion diagnostics

`SearchInfo` now includes `lexicalExpansions`. Each trace entry reports a folded query/context token and the indexed alternatives that were actually admitted to the lexical query, with source and relative weight.

Expansion source values:

- `surface`: exact folded token.
- `stem`: morphological variant.
- `slang`: Indonesian slang/canonical variant.
- `synonym`: curated synonym-group expansion.
- `synonym-stem`: stem generated from a synonym.
- `fuzzy`: bounded edit-distance candidate.

Example:

~~~ts
let lexicalTrace;

engine.search('Nadja sedang remembering', {
  session: false,
  debug: info => {
    lexicalTrace = info.lexicalExpansions;
  },
});
~~~

The trace is capped at 32 term entries per search callback. It contains query/context-side terms only, not the text of retrieved private memories. A variant appears only when it exists in the index and passes the current lexical eligibility checks.

## Existing systems reused

v4.3 deliberately reuses these established modules:

- `lang.ts`: folding, tokenization, Indonesian stemming, English stemming, slang, and synonym seed data.
- `lorebookSearch.ts`: inverted index, BM25 scoring, fuzzy candidate retrieval, context weighting, phrase/proximity signals, temporal and place signals, permission filter, and MMR.
- `entityResolution.ts`: canonical identity and explicit multi-word aliases with ambiguity reporting.
- `hybridRetrieval.ts`: BM25F, graph/entity expansion, RRF, and second-stage ranking.
- `retrievalEvaluation.ts`: labelled ranking metrics.

No second tokenizer or alias-resolution implementation is introduced.

## Safety and correctness boundaries

- Exact surface tokens are retained; variants are additive.
- Fuzzy similarity never grants access to a character's private memory.
- Fuzzy matches do not create or merge entity identities.
- The knowledge/candidate filter remains applied before pseudo-relevance feedback and final ranking.
- The original lorebook remains read-only and byte-for-byte immutable.
- The fuzzy stage is deterministic and dependency-free.

## Regression coverage

`tests/lexical-precision-v4.3.test.cjs` checks English stemming in Indonesian-dominant sentences, retrieval from a mixed-language sentence, one-character name typo recovery, and adjacent transposition handling.

The full repository audit is run through `npm run audit:repo`. It checks for byte-identical repository files and repeated substantial TypeScript/JavaScript function bodies. It intentionally ignores short repeated expressions and test assertions.
