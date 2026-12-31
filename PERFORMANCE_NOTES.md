# Performance notes for RoleplAI v5.0

## Context-assembly and retrieval benchmark

The existing `lorebookSearch.demo.ts` harness now supports configurable scales with `RPME_BENCH_SCALES`, query sets with `RPME_BENCH_QUERIES`, warm-up count with `RPME_BENCH_WARMUPS`, and measured iterations with `RPME_BENCH_ITERATIONS`. Defaults are 250, 1,000, and 2,500 source memories; three discriminative Dawnbreaker queries; two warm-ups; and nine measured iterations per query.

Each synthetic campaign includes source-backed memories, exact duplicate groups, 25/100/250 episode events by scale, 32 accepted project entities, and 320 accepted world facts. It measures ordinary context assembly, strict NPC-perspective context with episode retrieval, isolated strict memory and episode searches, structured BM25F catalog ranking, and the full hybrid retrieval/reranking path. Output includes cold sample, warm median/p90/p95, candidate/selected counts, episode counts, token usage, Node version, and machine-readable `BENCHMARK_JSON`. The benchmark is diagnostic only; no wall-clock threshold is used by regular CI. Post-GC heap deltas remain unavailable unless the runner is explicitly started with `--expose-gc`.

Benchmark run [52451123857](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52451123857) on Node 22.24.0 provides the first full baseline for the extended workload. At 2,500 source memories, its warm medians were 1.586 ms for ordinary context, 3.250 ms for strict NPC context with episodes, 28.562 ms for a 512-profile BM25F catalog, and 60.569 ms for hybrid retrieval/reranking. The context token budgets and synthetic permission checks passed.

After the context-cache and bounded episode-clone changes, run [52451667974](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52451667974) observed 1.485 ms, 3.063 ms, 26.489 ms, and 55.241 ms respectively at the 2,500-memory scale. An intermediate run [52451388745](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52451388745) reported higher context medians, illustrating hosted-runner variance. These separate workflow invocations are not a controlled paired experiment; **do not interpret the observed differences as a proven percentage speedup**. They establish workload scale and a repeatable measurement procedure, not Android-device performance.

The performance workflow runs on pushes that touch benchmarked engine source and can also be started manually. It uploads the text report as a 30-day artifact. No real lorebook, campaign content, model weights, or private chat data is used.


## Episode retrieval query reuse

The isolated benchmark now times strict memory search and strict episode search separately from full `buildContext()`. On Node 22.24.0, the before run [52452315261](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52452315261) measured 1.898 ms median for strict episode retrieval and 4.401 ms median for strict context assembly at the 2,500-memory / 250-episode scale. After moving query normalization/tokenization out of the per-episode scoring loop, run [52452818910](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52452818910) measured 1.327 ms and 3.393 ms respectively. The later per-record normalized-field WeakMap cache run [52454179359](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52454179359) measured 0.152 ms median for strict episode retrieval and 3.084 ms for strict context assembly at the same 2,500-memory / 250-episode scale. That is a promising stage-level result, but the same run slowed unrelated catalog/hybrid workloads too, indicating hosted-runner load. It is one before/after hosted-runner observation, not a controlled percentage guarantee or device-level performance claim.

`EpisodicMemoryStore.search()` now builds one `EpisodeQueryContext` for the scan. It contains the original raw query for the explicit participant-ID substring check, the normalized query for exact-phrase matching, and the de-duplicated query tokens for field overlap. Every candidate reuses those values. Field overlap now uses the shared token Set for exact membership rather than rebuilding filtered query-token arrays and linearly scanning them for every field. The score weights, field order, place-token exclusion, participant matching (using the untouched raw query), match-field ordering, and deterministic result sorting remain unchanged. The portable TypeScript regression compares repeated scores and ordered matched-field diagnostics as well as detached episode output.


The event-record side of the query now has a cache as well. A module-level `WeakMap` keyed by the private immutable-by-replacement episode record stores normalized title/place/purpose/occasion/time-label/tag text, unique field tokens, and place-token exclusions. This avoids re-normalizing each record's fields for every search. It requires no manual invalidation: `record()`, `attachMemory()`, and `detachMemories()` replace the internal record object on update, producing a fresh WeakMap key. Caller-visible values are detached copies and never become cache keys. The portable regression replaces the same episode ID with entirely new title, purpose, occasion, and tags, then verifies the prior text is no longer searchable.


## Context assembly allocation changes

`RoleplayMemoryEngine` now builds duplicate membership and cluster-provenance lookup maps in the same revision-scoped cache as the exact-consolidation result. Internal context assembly reuses those maps directly instead of calling the public `consolidate()` method, cloning all result arrays, and rebuilding the same maps on every turn. Public callers still receive detached result arrays, so caller mutation cannot corrupt internal state. The cache is invalidated by the existing source-ledger revision changes and is reconstructed from authoritative source records after snapshot restoration.

`EpisodicMemoryStore.search()` now retains internal record references only while applying lifecycle/knowledge/geography/time filters, calculating scores, sorting, and limiting. It clones nested episode values only for the bounded results returned to the caller. This preserves detached-output behavior while avoiding deep copies for eligible hits discarded by the result limit.

Regression coverage includes cache refresh after source insertion/removal, public consolidation-result mutation, snapshot restoration, episode result limits, accepted/candidate filtering, stable ordering, and mutation of returned episode records. No persisted schema, ranking formula, access rule, ordering rule, or token-budget policy changed. The benchmark evidence remains too noisy to claim a robust wall-clock improvement; the changes are justified primarily by the directly observed allocation pattern and bounded-copy design.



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

## Source lifecycle reverse indexes

The incremental memory index now maintains a derived `sourceId → memory IDs` map. `syncSource()` resolves stale IDs from the exact source bucket instead of filtering every indexed record, and source-scoped engine listing/removal uses the same index. When a stable memory ID changes source ownership, the old bucket is unlinked before the new bucket is populated. Batch removals update the reverse map, and snapshot restoration rebuilds it from authoritative memory records. The index is not serialized separately and no snapshot schema changed.

The episodic store now maintains a derived `memory ID → episode IDs` map. Replacing an event rebuilds its outgoing source links; attaching memory adds only new edges; detaching source memory IDs visits only the episodes reached through those reverse edges. Shared memory links, remaining links, unrelated episodes, and snapshot restoration are covered by regression tests. These changes reduce work from scanning every source record or every episode to processing the relevant source bucket or affected episode set. No wall-clock speedup is claimed; the next audit still needs to inspect namespace-prefix lorebook refresh and host semantic-sidecar invalidation for broad scans.

## Character-name addressing guidance

Character profile rendering now tells the model that the canonical personal name is the default for ordinary narration and familiar direct address. Role/title labels remain descriptive status, and should appear only when the speaker relationship, established address custom, or scene formality naturally warrants them. The instruction explicitly discourages repetitive title-based vocatives. Role/title phrases are also weaker profile-activation cues, so a scene mentioning only `CEO` can still select Dan's canonical profile and deliver its name guidance to the model. Name/alias matches retain stronger activation weight than role-only matches. This is a prompt-quality intervention, not a deterministic output validator: a weak or poorly instructed generation model can still ignore it. A synthetic prompt regression verifies role-only activation and rendered guidance, but real-model dialogue frequency must be evaluated in RoleplAI with representative scenes before claiming the behavior is fixed in every model.

## Namespace-scoped lorebook refresh

`RoleplayMemoryEngine.importLorebookChunks()` previously found prior namespace records by filtering the complete authoritative memory ledger. It now calls `IncrementalMemoryIndex.listRecordsBySourcePrefix()` which iterates source buckets, selects only bucket IDs whose exact source ID begins with the namespace prefix, and returns detached records in deterministic ID order. The subsequent record deletion, episode detachment, lexical posting removal, and semantic sidecar invalidation retain their existing exact changed-ID behavior. This reduces the lookup's record-level scan to the relevant source buckets and records; it is an algorithmic change, not a measured latency claim. Prefix isolation is covered by a regression including similarly named namespaces.

## Indonesian kinship and honorific semantics

Character profiles can now carry optional `addressing` metadata to preserve speaker-specific forms of address without confusing them with names or aliases. When profile facts/relationships/addressing contain `Abang` or `Mas`, the rendered prompt explicitly treats them as Indonesian kinship/respect address terms, not personal names, prohibits stacking both in one vocative, and preserves different valid forms by speaker convention. Standalone `Abang` and `Mas` are excluded from personal-name alias matching and rendering, while full forms such as `Abang Dhanendra` can still activate the Dhanendra profile. Regression fixtures verify family `Abang Dhanendra` versus Javanese household staff `Mas Dhanendra`. This is prompt guidance, not a deterministic dialogue postprocessor; evaluate real generated scenes before claiming universal compliance.

The labelled retrieval-quality regression suite now includes Indonesian-English code-switching, personal-name plus kinship-address cues, strict NPC knowledge isolation, repeated visits at the same canonical place, and exact fictional-day filtering. These cases are deterministic synthetic fixtures and do not constitute a human-labelled production corpus or justify ranking-weight changes. Additional paraphrase variants and multi-speaker knowledge-boundary cases remain the next quality-evaluation expansion.


## Labelled retrieval and relationship semantics

The labelled synthetic suite now includes additional Indonesian/English paraphrases for family scenes and company roles, plus strict NPC-knowledge checks. These tests assert top-three recall for known synthetic fixtures; they are not a human-labelled production corpus, and ranking weights were not changed. Character relationship planning now supports typed identity-linked facts with biological-parentage and co-resident-household distinctions. Optional `knownByCharacterIds` prevents a character from receiving relationship facts they have not learned. The lorebook parser extracts explicit biological mother/child statements, explicit told/understands cues, and positive co-residence clauses. Names that occur only in a negated clause (for example `not Vanya`) are not treated as co-residents. Ambiguous family relationships remain unresolved rather than guessed. Adoption, guardianship, step-parent, and broader language variants remain future coverage.

## Family relationship and direct-address quality

A deterministic family-graph pass now derives step-parent links only from two independent explicit facts: an existing biological parent-child edge and an explicit spouse relationship for that biological parent. Co-residence is retained as a separate attribute and is not used to infer parentage. Prompt assembly gives a child direct maternal/paternal address guidance from biological relationship facts, so a mother's cousin does not become the child's aunt in dialogue. The non-biological step-parent remains a meaningful household parent, with explicit affectionate address details such as `Bunda` retained. Synthetic tests cover a six-child blended household, five biological children of one couple, a child of the father and another mother, and explicit knowledge boundaries. These are correctness regressions, not a claim of improved model output across all lorebooks.
