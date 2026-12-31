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

### 0. Structured lorebook ingestion and management

- [x] Add a deterministic, source-preserving structure extractor for lorebook category, explicit date/time, location, labelled participants, and labelled fields.
- [x] Enrich every immutable lorebook import with typed search tags so metadata participates in the existing lexical index and reranking without changing ranking weights.
- [x] Persist the extracted structure on `MemoryRecord.lorebookStructure`, deep-clone nested metadata on public reads, and round-trip it through the existing snapshot schema.
- [x] Add regression coverage for mixed Indonesian/English event headers, missing metadata, source preservation, and automatic metadata indexing.
- [x] Split dated event markers into independent chunks and expose structured preview and read-only entry browsing in RoleplAI.
- [x] Add validated, source-preserving metadata overlays with rollback backups and dense/ColBERT sidecar invalidation.
- [ ] Add safe migration/reprocessing for legacy lorebooks, canonical entity/alias resolution, and relationship/episode extraction; evaluate retrieval quality with labelled queries before changing ranking weights.

### 1. Reproducible context and retrieval benchmarks

- [x] Extend the existing deterministic large-corpus harness rather than creating a duplicate tool.
- [x] Support configurable benchmark scales through `RPME_BENCH_SCALES` and query sets through `RPME_BENCH_QUERIES`.
- [x] Benchmark ordinary context, strict NPC-knowledge context with episodes, isolated strict memory and episode retrieval, structured BM25F catalog search, and hybrid retrieval/reranking.
- [x] Include episode counts, candidate/selected counts, token budgets, warm-up policy, measured iterations, percentiles, Node version, and machine-readable benchmark output.
- [x] Make the workflow run on relevant engine-source changes and upload a 30-day benchmark report artifact; keep wall-clock timings out of pass/fail CI.
- [x] Capture a Node 22.24.0 baseline and a post-change benchmark. The reports show warm context medians in the low-single-digit millisecond range at 250-2,500 synthetic memories, plus higher costs for structured catalog/hybrid retrieval.
- Continue repeating the same benchmark before attributing small timing differences to one code change. Hosted-runner variance is visible; no stable performance percentage is claimed yet.

### 2. Context assembly allocation profile

- [x] Cache duplicate membership and cluster-provenance lookup maps together with the consolidation result for the exact memory-ledger revision. Public `consolidate()` still returns detached copies.
- [x] Prepare normalized episode-search query text and tokens once per event scan instead of repeating that work for every candidate episode; use a shared token Set for field-overlap membership and preserve the original raw query for participant-ID matching.
- [x] Cache normalized episode field phrases and tokens in a WeakMap keyed by private immutable-by-replacement records, with a same-ID replacement regression to prevent stale search content.
- [x] Keep episode records as internal read-only references during filtering/scoring/sorting and clone only the bounded result set after applying the caller's limit.
- [x] Add source mutation, public-result mutation, snapshot restoration, result-limit, review-gate, deterministic-order, and detached-output regression coverage.
- Same-scale hosted runs observed strict episode-search medians of 1.898 ms baseline, 1.327 ms after query preparation reuse, and 0.152 ms after per-record normalized-field caching; strict context medians were 4.401, 3.393, and 3.084 ms. The final run slowed unrelated catalog/hybrid paths too, so repeat under comparable runner conditions before claiming a stable gain.
- Continue inspecting retrieval and context sub-stages before adding more caches. Every retained cache needs clear invalidation tied to source/episode mutation and snapshot restoration.

### 3. Review index lifecycle and invalidation costs

- [x] Trace source replacement/removal through the memory ledger, incremental lexical index, episode links, semantic sidecars, and derived caches.
- [x] Add a maintained `sourceId → memory IDs` reverse index so source-scoped reads/replacements/removals avoid scanning the complete memory ledger.
- [x] Add a maintained `memory ID → episode IDs` reverse index so detaching source links avoids scanning unrelated episodes.
- [x] Keep reverse indexes derived from authoritative records and rebuild them during snapshot restoration; test source moves, shared episode links, removals, and restore.
- [x] Audit namespace-prefix lorebook refresh (`importLorebookChunks`) and semantic-sidecar host invalidation. Namespace refresh now resolves prior IDs through the source reverse index; host semantic sidecar invalidation already consumes exact changed/removed IDs rather than scanning all vectors. Preserve exact namespace/source boundaries.
- [x] Add explicit Indonesian kinship-address prompt semantics: personal name remains canonical; `Mas` and `Abang` are mutually exclusive honorifics in one address; preserve speaker-specific family and Javanese usage.
- [ ] Evaluate retrieval quality with labelled Indonesian-English code-switching, aliases, kinship terms, repeated visits, temporal references, and strict NPC knowledge.

### 4. Evaluate retrieval quality alongside speed

- [x] Add labelled synthetic cases for Indonesian-English code-switching, aliases, repeated visits, exact temporal windows, and strict NPC knowledge. Keep relevance labels separate from production memory data.
- [x] Expand labelled Indonesian-English query paraphrases and multi-speaker knowledge-boundary cases without tuning ranking weights.
- [x] Add typed, identity-linked character relationship facts that distinguish biological parentage from co-resident caregivers and can be restricted to NPCs who know the fact.
- [x] Extract explicit biological mother/child links from clear lorebook statements and preserve explicit child-awareness wording.
- [x] Extract positive co-residence links from explicit lorebook clauses while excluding names in negated clauses such as `not Vanya`; co-residence never implies biological parentage, and a parent's cousin is not promoted to the child's aunt/uncle when direct parentage is explicit.
- [x] Derive step-parent relationships only when explicit biological parentage and an explicit marriage/spouse link identify the social parent; preserve co-residence and recorded affectionate address details without changing biological parentage.
- [x] Keep multiple children as separate canonical identities and retain each child's distinct biological parents and household relationships.
- [x] Add deterministic adoption and guardianship extraction with explicit adoptive-parent versus legal-guardian distinctions, mirrored parent/child facts, and per-character knowledge boundaries; keep adoption separate from biological parentage.
- Keep relevance labels separate from production memory data.
- Do not tune ranking weights based only on runtime speed or unlabelled model output.

## Deferred / gated

- **LambdaMART training:** defer until a privacy-safe, human-labelled relevance dataset and reproducible train/validation split exist. Keep the deterministic heuristic as the baseline.
- **Semantic model execution:** optional and outside the default lightweight engine. The on-device dense retrieval contracts now support EmbeddingGemma 2 embeddings and a Qwen3 cross-encoder reranker through injected host adapters. Android model delivery/inference remains opt-in and must preserve BM25F fallback. Do not change ranking weights or claim device performance before labelled retrieval evaluation and physical-device measurements.
- **Persistent BM25F catalog caching:** defer until catalog mutation and invalidation semantics can be made explicit. Object-identity-only caches risk stale character or asset data.
- **Thermal and battery claims:** require measurements on the target Android device under a repeatable workload.

## Engineering invariants

- TypeScript remains the canonical implementation.
- No large ML model or heavyweight inference dependency is required for the default engine; native embedding/reranking providers remain optional host adapters.
- Keep hard knowledge, identity, geography, chronology, review, and episode eligibility checks ahead of ranking.
- Preserve deterministic tie-breaking and source provenance.
- Keep persisted snapshot schemas unchanged unless a separately reviewed migration is genuinely required.
- Never modify or commit the user's original lorebook or private roleplay corpus.
- Every completed optimization must include focused regression tests and a clear statement of what was not measured.
