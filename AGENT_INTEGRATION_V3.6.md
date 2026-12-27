# v3.6 integration contract for the host-app coding agent

This guide describes how to connect v3.6 to an existing roleplay application. It is an integration contract, not a request to rewrite the source lorebook or replace the application's transcript format.

## Preserve these boundaries

1. Treat the original lorebook as immutable, read-only source material. Do not rewrite, normalize, reformat, or save changes over it.
2. Keep the existing v3.1 scene continuity, v3.2 temporal world state, v3.3 character mind, v3.4 identity/address rules, and v3.5 contradiction ledger intact.
3. Pass the exact latest user turn to `planContext()`. The `*action*`, quoted dialogue, and narration parser creates retrieval-only views; it does not rewrite the user's message or decide who spoke/heard anything.
4. In strict NPC mode, always supply `perspectiveCharacterId` or `speakerCharacterIds`, plus the knowledge graph and any other provenance required by the existing app integration.
5. Never bypass the `candidateFilter` or the `RoleplayKnowledgeGraph` permission checks. The ranker only sorts allowed candidates. A high score is never a reason to reveal a private fact.
6. Use a trained LambdaMART model only after loading it through `deserializeLambdaMARTModel()`. If no trained model exists, use the heuristic mode.
7. Do not create relevance labels from the model's own predictions. Only human-reviewed or trusted curated grades become training labels.

## Runtime call sequence

1. Load/build `LorebookSearch`, `LorebookCatalog`, `RoleplayKnowledgeGraph`, and the campaign's world/character state as your app already does.
2. Load the optional model JSON from the app's own persistence layer. Validate it using `deserializeLambdaMARTModel()`.
3. Call `planContext()` with the original latest user message, recent messages oldest-to-newest, target context/output budgets, the active NPC perspective, and strict knowledge isolation.
4. Let `planContext()` call `searchRoleplayHybrid()`. The first stage uses existing lexical/time/place/vector search, BM25F, graph expansion, and RRF. The second stage applies either heuristic, LambdaMART, or RRF-only ordering.
5. Send only `plan.history`, `plan.loreText`, and the other intended output fields to the model. In strict mode, do not substitute the raw, unfiltered transcript for `plan.history`.
6. Persist the plan's ordinary app output as usual. Ranking diagnostics are optional and separate from prompt content.

## Model selection

- No model: omit `rankerModel` and use `rankerMode: 'heuristic'` (this is also the default).
- Trained model: load JSON with `deserializeLambdaMARTModel()`, then supply both `rankerModel` and `rankerMode: 'lambdamart'`.
- Comparison run: use `rankerMode: 'rrf'` to compare the new ranker against original RRF ordering.
- Do not pass arbitrary objects as a model. The runtime validates model metadata and tree nodes before scoring candidates.

## Collecting evaluation/training examples

1. Set `captureRankingDiagnostics: true` only on turns selected for evaluation or feedback collection.
2. Read `plan.ranking.candidates`. Each item contains a chunk ID, the final score, and the feature vector. The diagnostics intentionally do not duplicate chunk text.
3. Resolve candidate IDs through the app's own `LorebookSearch.getChunk(id)` or trusted source viewer when presenting candidates to a reviewer. Do not show a reviewer any candidate that did not pass the NPC's knowledge filter.
4. Ask a trusted reviewer to assign a grade: `0` irrelevant, `1` weak, `2` useful, `3` strong, `4` essential. Do not silently convert an unlabelled result into grade zero.
5. Convert only explicit labels with `createLTRTrainingRows(queryId, candidates, relevanceByDocumentId)`.
6. Store the rows in a separate training dataset. Keep all candidates for one query in the same train/validation/test split.
7. Train offline with `trainLambdaMART()`. Compare against the heuristic baseline with `evaluateRanking()` on held-out queries before deploying the model.
8. Save the deployed model with `serializeLambdaMARTModel()` in the app's model/config storage. Do not store it by modifying the lorebook.

Suggested early dataset: 100–200 varied labelled queries if practical, with deliberate hard negatives. Include examples for wrong family identity, wrong form of address, wrong asset owner, wrong location/room, future events, stale facts, and NPC knowledge boundaries. This is a data-collection recommendation, not a statement that the package contains those labels.

## Agent verification checklist

- [ ] The latest user message is passed unchanged as `query`.
- [ ] Prior messages are ordered oldest-to-newest and do not duplicate the latest user turn.
- [ ] Strict NPC mode supplies the actual active character ID(s).
- [ ] The knowledge permission filter runs before retrieval results reach RRF and reranking.
- [ ] `plan.history` is used instead of raw unfiltered transcript text when strict mode is active.
- [ ] No model means heuristic mode; LambdaMART mode always receives a validated model.
- [ ] Training rows contain only permission-filtered candidate IDs/features and explicit human grades.
- [ ] Training/validation/test splits are grouped by query ID.
- [ ] The original lorebook file remains byte-for-byte unchanged.

## Where to look in the source

- `learningToRank.ts`: feature schema, baseline weights, LambdaMART training/inference, model validation, evaluation, and training-row conversion.
- `hybridRetrieval.ts`: candidate fusion, feature extraction, model selection, and final reranking.
- `contextPlanner.ts`: app-facing model/weight options and optional permission-filtered ranking diagnostics.
- `learningToRank.test.ts`: baseline/model integration, JSON round-trip, strict permission filtering, context-planner diagnostics, and label conversion regression tests.
