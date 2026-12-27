# Roleplay Search vNext: validation report

## Source integrity

- Source: user-provided `Lorebook_nadia_2.txt`.
- File size: 7,291,651 bytes (about 7.29 MB).
- Lines: 41,936.
- SHA-256 before and after all parsing, indexing and integration tests: `92a9fa93ea6ab5cc297a7ed32f39abfee94e2c30e36ffeb640cd19e42eb6f2f3`.
- Result: identical hash. The lorebook was read-only and is not included in this package.

## In-memory extraction

| Measure | Result |
|---|---:|
| Character profiles | 54 |
| Scoped inventory assets | 101 |
| Runtime search chunks | 9,826 |
| Distinct Alphard identities | 6 |

Nadia's role was extracted as Chief Financial Officer of PT Hermawan Holdings Tbk and financial adviser/commissioner of PT Narendra Corporation Indonesia Tbk. Her age is not stated in the source and remains undefined.

The six Alphard identities remain separate: Kasultanan fleet, Ponjong rental provider, Narendra-Hermawan corporate fleet, Golden Bird taxi, JetQuay Haneda fleet and Ko Alvin's personal vehicle. Nadia's personal Phantom and the JetQuay Changi Phantom also remain separate records.

Small-inventory checks distinguish nanofiber pillows, bolsters, the custom duvet insert, room-specific beds, linen sets and related household assets. Repeated catalogue/invoice references to the same commissioned bed are reconciled into one room-assigned asset; different beds in separate rooms remain separate.

## Tests executed

All tests below passed in the final run:

- Strict TypeScript compilation with TypeScript 5+ targeting ES2022.
- `roleplaySearch.regression.ts`.
- `roleplayKnowledge.test.ts`: 62 assertions covering BM25F, RRF, character identity, profile-field permissions, asset ownership/location permissions, public-event/private-fact separation, explicit witness/telling/reading grants, history filtering, mixed-audience segments, dynamic NPCs/assets, multi-speaker intersections, persistence, source-linked grants and rewind/revocation.
- `roleplaySearch.realCorpus.test.ts` against the unchanged 7.29 MB lorebook.
- `lorebookSearch.demo.ts`: all checks passed, including date/place parsing, scene continuity, a generated 5.30 MB corpus, snapshot restoration and the 250,000-token context-window demonstration.

The regression suite verifies these important privacy invariants:

1. Mentioning a character or listing them as an event participant does not make them a witness.
2. Seeing a person does not reveal their identity, job, age or relationships. `recognizedCharacterIds` is separate from physical scene narration.
3. Seeing an asset can reveal the observed identity/model only, not its owner, operational scope or stored location.
4. A public event summary does not make attached private `factIds` public.
5. A private utterance is available only to its speaker and explicitly supplied `heardBy` characters.
6. Recent transcript history is filtered as well as retrieved memories. Mixed-audience replies are reconstructed only from authorized segments.
7. Rewinding an event removes grants caused by it while preserving independent grants learned earlier.
8. A multi-NPC shared prompt receives only facts known by every listed speaker. Separate per-NPC plans are recommended when knowledge differs.

## Synthetic performance demonstration

The local synthetic 5.30 MB / 15,798-chunk demo produced these measurements in this container:

| Measurement | Result |
|---|---:|
| Indexing after chunking | 1,430 ms |
| Heap after compaction | ~98 MB (not GC-measured) |
| Snapshot binary | 6.2 MB |
| Snapshot metadata | 9.1 MB |
| Snapshot creation | 42 ms |
| Snapshot restoration | 391 ms |
| Search latency, limit 120 / pool 400 | median 24 ms, p90 30 ms |

These timings are environment-specific and are not a guarantee for the user's target device.

## Context-window demonstration

The synthetic 250,000-token demonstration used:

- Maximum context: 250,000 tokens.
- Reserved output: 8,000 tokens.
- Fixed/system prompt: 3,000 tokens.
- Latest query: 20 estimated tokens including overhead.
- Usable window: 238,980 tokens.
- Initial split: 40% lorebook / 60% history.
- Final included context: 235,926 tokens (98.7% of usable budget).
- All planner budget checks passed.

This demo used the fallback token estimator (`tokenCountEstimated: true`), not a target-model tokenizer. Production integration must supply the exact tokenizer for the selected model.

## Important operational requirements

- The knowledge ledger is not inferred perfectly from prose. The host app must record who actually heard, witnessed, read, or was told information as each turn occurs.
- In strict NPC POV, old chunks/messages without explicit knowledge provenance are withheld. This is intentionally fail-closed and means existing archives need metadata/grants before NPCs can use them.
- When one generated assistant response contains public narration and private dialogue, save the original transcript canonically but pass separately permissioned `segments` to the context planner.
- After `planContext()`, feed the model only the returned sanitized `history` and `loreText`. Do not also pass the raw transcript through a different prompt path.
- Record player speech as an NPC-heard utterance only when the active NPC actually heard it. Do not treat OOC instructions as in-world knowledge.
- On edit/rewind, call `rollbackEvent()` for each event created by the removed turn and remove its associated search chunks. Tie later tellings/profile grants to their source event IDs when they should be revoked with that turn.
- A large labelled query set is still needed to prove statistical ranking superiority over classic BM25. Current tests prove the tested behaviors and integrity, not universal ranking superiority.


## Follow-up roleplay-aware retrieval upgrade

The package now includes `roleplayInput.ts`. It losslessly separates explicit asterisk stage directions, quoted dialogue, and unmarked narration into independent retrieval-only views. `searchRoleplayHybrid()` runs a search pass for each available view and fuses the results with the full-message stream using RRF. `planContext()` exposes the segmentation as `inputAnalysis`; the original query remains unchanged for prompt injection and token accounting. The parser does not infer dialogue speakers, listeners, witnessed actions, or world-state changes.

Validation after this upgrade:

- Strict TypeScript compilation passed.
- `roleplaySearch.regression.ts` passed.
- `roleplayKnowledge.test.ts` passed, including the supplied Indonesian action + quoted-dialogue example and checks for separate action/dialogue retrieval streams.
- `lorebookSearch.demo.ts` passed, including the 250,000-token context-window demonstration.
- `roleplaySearch.realCorpus.test.ts` passed against the original 7,291,651-byte lorebook.
- SHA-256 before and after the real-corpus test remained `92a9fa93ea6ab5cc297a7ed32f39abfee94e2c30e36ffeb640cd19e42eb6f2f3`.

This is a deterministic query-structure improvement with regression coverage, not yet a measured claim of higher nDCG/MRR on a labelled real-chat benchmark.

## v3.6 validation note

The v3.6 source archive did not include the original `Lorebook_nadia_2.txt` source. Therefore, the v3.6 update was validated with the existing synthetic/regression suites and not with a fresh real-corpus run. The source lorebook remains outside the package and must remain read-only during host-app integration.

## v3.7 validation note

The v3.7 memory-intelligence modules were validated with strict TypeScript compilation and nine available non-real-corpus regression test programs, including the dedicated memory-engine tests and the existing search, privacy, continuity, temporal, mind, entity, reconciliation, and learning-to-rank tests. The original lorebook was not included in the uploaded v3.6 source archive, so `roleplaySearch.realCorpus.test.ts` was not run for v3.7. Historical results above describe earlier source/package test runs and must not be interpreted as a fresh v3.7 real-corpus result.
