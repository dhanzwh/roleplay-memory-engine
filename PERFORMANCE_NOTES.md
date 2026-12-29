# Performance notes for RoleplAI v5.0

## Context-assembly benchmark

The existing `lorebookSearch.demo.ts` harness now also creates synthetic `RoleplayMemoryEngine` campaigns at 250, 1,000, and 2,500 source memories, with 32 accepted project entities and 320 accepted world facts per scale. It reports a cold context-build sample, two warm-up calls, nine measured warm calls, high-resolution median and p90 latency, candidate/selected counts, token-budget checks, Node version, and an optional post-GC heap delta when run with `--expose-gc`. The benchmark uses synthetic fixture text only and keeps timing informational; it does not introduce flaky CI thresholds or claim device-level thermal/battery effects. A separate Node regression test exercises 160 source memories and 36 accepted world facts, asserting deterministic selected IDs, candidate exclusion, world-fact rendering, and token-budget compliance. The repository exposes the complete demo harness through the manually triggered `.github/workflows/performance.yml` workflow; its logs provide the runtime-specific measurements without making ordinary CI depend on noisy wall-clock thresholds. Extend this harness with episode and knowledge-permission workloads before using it to justify deeper context-assembly changes.

## Geographic context synchronization

`RoleplayMemoryEngine.buildContext()` synchronizes canonical geographic places with the temporal world-state ledger. The previous path called `geography.toJSON()` on every context build, cloning every country, location, and alias before checking which places already existed. It also called `worldState.getEntity()` for every location, cloning existing world entities merely to test membership.

The registry now exposes ID-only location iteration, avoiding the full country snapshot, aggregate arrays, and per-location clones for already-synchronized places. The world-state ledger exposes `hasEntity()` for a direct membership check. Synchronization fetches a detached location record only when its world entity is missing, retains the same registration fields, skips existing IDs, and does not overwrite host-owned world entities. Focused regression tests cover detached iteration, idempotence, and preservation of existing entities. This reduces avoidable snapshot and entity-copy allocations; no wall-clock, memory, or thermal improvement is claimed without a controlled benchmark.

The app's v5.0 performance pass includes one canonical engine-side optimization in `roleplayMemoryEngine.ts`.

During context assembly, exact-duplicate membership was already mapped by record ID, but each selected memory then searched the complete duplicate-cluster array again to recover source references. The engine now creates a cluster-ID map once per context build and uses constant-time lookups for selected records.

This does not change duplicate detection, source-reference aggregation, candidate ordering, review status, memory permissions, geographic locks, snapshot schema, or persisted data. The application vendor copy is updated byte-for-byte with this canonical source.

This is an implementation optimization, not a memory-engine schema or feature-version change.

## World-evolution context rendering

`TemporalWorldStateEngine.renderEvolutionContext()` now reuses one detached, name-sorted accepted-entity list for alias matching, long-lived project/situation selection, and final entity selection. This removes two redundant full-registry clone/sort passes while preserving the existing selection order. It also previously filtered the complete eligible fact list twice for every selected entity, producing repeated scans proportional to the number of entities multiplied by the number of facts. It now groups accepted active and planned facts by subject in one pass, then renders each entity from its own bucket. The source query still controls fictional-time, planned-state, candidate, and dispute eligibility; each bucket retains the query's deterministic fact order. A focused regression covers current/planned output, order, and candidate exclusion. This is an algorithmic reduction in repeated filtering, not a measured latency claim.

## Hybrid ranking pass

`searchRoleplayHybrid()` previously rebuilt character and asset lookup maps, expanded the same structured entity candidates, collected graph labels, and split/normalized query phrases for every fused candidate. Those values are now prepared once per query and reused across the bounded rerank pool. Each candidate's text is normalized once before checking entity, graph, and exact-query phrase evidence.

This is an allocation and repeated-string-processing reduction. It does not change feature definitions, ranking weights, candidate order inputs, hard eligibility/knowledge filters, snapshot formats, or persisted data. A synthetic regression test checks stable feature output across repeated searches. No latency or thermal benchmark is claimed; the repository CI is the verification boundary until a representative corpus and target device are available.

The BM25F entity search now builds per-field term-frequency maps and field lengths once per document. Query-term frequency checks use map lookups instead of repeatedly reducing full token arrays, while document frequency uses the same precomputed maps. The BM25F formula, field weights, phrase boost, normalization, and tie-breaking are unchanged. Synthetic tests cover deterministic BM25F output and matched-field reporting.

Reciprocal-rank fusion now tracks the earliest-ranked representation in a small ID-to-rank map. This removes a temporary `Object.values()` allocation and `Math.min()` scan whenever a candidate appears in another retrieval stream. The original RRF contributions, stream provenance, and earliest-representation selection rule remain unchanged; a synthetic regression covers both the ordering and selected item.
