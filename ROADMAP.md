# Engineering Roadmap

This roadmap tracks implementation work independently from package and feature-version numbers. Items move to **completed** only after the code, focused regression coverage, and repository CI agree. Performance claims remain unmeasured until a reproducible benchmark is available.

## Completed

- [x] Reuse one detached accepted-entity collection during world-evolution selection instead of repeatedly cloning and sorting the full registry for alias matching and entity selection.

- [x] Group eligible world facts by subject once before rendering evolution context, replacing repeated full-fact-list scans for each selected entity while preserving current/planned and review-state semantics.

- [x] Remove full geography snapshot creation and redundant world-entity cloning from per-turn place synchronization; retain detached location values and existing-entity protection.

- [x] Reuse query-level entity aliases, graph labels, and normalized query phrases across hybrid reranking candidates.
- [x] Normalize each candidate chunk once for entity, graph, and exact-query phrase evidence.
- [x] Precompute BM25F per-document field term frequencies and field lengths instead of rescanning token arrays for every query term.
- [x] Track the earliest-ranked RRF representation directly instead of allocating and scanning `Object.values(ranks)` for each overlapping candidate.
- [x] Add synthetic regression coverage for deterministic BM25F output, hybrid feature output, and RRF item-selection behavior.

## Next priorities

### 1. Establish a reproducible performance baseline

- [x] Extend the existing deterministic large-corpus harness in `lorebookSearch.demo.ts` rather than creating a duplicate benchmark tool.
- [x] Add repeatable context-assembly workloads at 250, 1,000, and 2,500 source memories, with 320 synthetic world facts per scale.
- [x] Report warm-up policy, measured iteration count, median/p90 latency, corpus size, Node.js version, and optional post-GC heap delta.
- [x] Add a deterministic context-assembly regression covering 160 source memories, 36 world facts, review-state exclusion, and shared token-budget limits.
- [ ] Add configurable benchmark scales and repeatable query sets for structured BM25F, hybrid fusion/reranking, and permission-filtered context assembly.
- [ ] Run and record a reproducible baseline on a documented Node.js runtime before optimizing a newly measured context-assembly hotspot.
- Keep benchmark results informational initially; do not introduce flaky wall-clock CI thresholds.

### 2. Profile context assembly at campaign scale

- Inspect repeated cloning, sorting, filtering, and token-count operations in `RoleplayMemoryEngine.buildContext()`.
- Use large synthetic campaigns with thousands of memories and episodes.
- Optimize only measured hot paths, preserving review-state, knowledge, geography, chronology, and token-budget gates.

### 3. Review index lifecycle and invalidation costs

- Trace source replacement/removal through the memory ledger, incremental lexical index, episode links, and derived caches.
- Identify repeated full scans that can be replaced by maintained reverse indexes without weakening source-scoped deletion.
- Add mutation and snapshot round-trip regressions before introducing any cache.

### 4. Evaluate retrieval quality alongside speed

- Expand synthetic labelled cases for Indonesian-English code-switching, aliases, repeated visits, temporal references, and strict NPC knowledge.
- Keep relevance labels separate from production memory data.
- Do not tune ranking weights based only on runtime speed or unlabelled model output.

## Deferred / gated

- **LambdaMART training:** defer until a privacy-safe, human-labelled relevance dataset and reproducible train/validation split exist. Keep the deterministic heuristic as the baseline.
- **Semantic model execution:** optional and outside this lightweight optimization track. Do not download or bundle large model weights, make semantic retrieval mandatory, or claim Android performance without device measurements.
- **Persistent BM25F catalog caching:** defer until catalog mutation and invalidation semantics can be made explicit. Object-identity-only caches risk stale character or asset data.
- **Thermal and battery claims:** require measurements on the target Android device under a repeatable workload.

## Engineering invariants

- TypeScript remains the canonical implementation.
- No large ML model or heavyweight inference dependency is required for the default engine.
- Keep hard knowledge, identity, geography, chronology, review, and episode eligibility checks ahead of ranking.
- Preserve deterministic tie-breaking and source provenance.
- Keep persisted snapshot schemas unchanged unless a separately reviewed migration is genuinely required.
- Never modify or commit the user's original lorebook or private roleplay corpus.
- Every completed optimization must include focused regression tests and a clear statement of what was not measured.
