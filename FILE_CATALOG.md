# Repository File Catalog

This file is the single path-by-path index of the repository. Each entry describes the responsibility of the file that actually exists in the repository, not a generic import label. Historical design and integration documents are identified as historical so they are not mistaken for proof that an old or optional path is active.

**Repository:** `dhanzwh/roleplay-memory-engine`  
**Catalog scope:** all tracked files present on the `main` branch when this catalog was written.  
**Current package version:** `0.1.0-alpha.1`  

## Repository automation and configuration

| File | Description |
|---|---|
| `.github/ISSUE_TEMPLATE/bug_report.md` | Issue form for reporting reproducible defects. It prompts reporters for the affected version, expected behavior, actual behavior, reproduction steps, and relevant logs so bugs can be triaged without guessing. |
| `.github/ISSUE_TEMPLATE/feature_request.md` | Issue form for proposing a feature. It captures the problem, desired behavior, alternatives, and compatibility or integration considerations. |
| `.github/PULL_REQUEST_TEMPLATE.md` | Pull-request checklist covering the change summary, verification performed, documentation, compatibility, and source-lorebook immutability. |
| `.github/workflows/ci.yml` | GitHub Actions workflow for installing the declared TypeScript toolchain, running strict type-checking, and building and executing regression tests on pushes, pull requests, and manual dispatch. |
| `.github/workflows/performance.yml` | GitHub Actions benchmark workflow for relevant engine-source pushes and manual dispatch. Runs the large-corpus retrieval, snapshot, context-planner, configurable strict/episodic context, BM25F, and hybrid retrieval workloads, then uploads a 30-day text report without adding timing thresholds to normal CI. |
| `.gitignore` | Excludes generated build output, local dependencies, temporary files, and local-only artifacts from version control. It does not authorize ignoring or mutating the original lorebook. |
| `package.json` | Defines the npm package metadata, alpha pre-release version, TypeScript build/check commands, repository audit command, automated test command, runtime requirement, and public package entry points. |
| `tsconfig.json` | Configures strict TypeScript compilation targeting ES2022/CommonJS and emits JavaScript plus declaration files into the ignored `dist/` directory. |

## Project entry points and integration guidance

| File | Description |
|---|---|
| `README.md` | Main project introduction. Explains the engine's capabilities, current development line, architecture, setup commands, host integration obligations, verification boundaries, immutable-source rule, and links to deeper documentation. |
| `FILE_CATALOG.md` | This file. Provides an individual description for every repository file and identifies legacy documents versus current implementation modules. |
| `AGENT_TASK.md` | Main task brief for a coding agent integrating the engine into a host roleplay application. It defines architecture constraints, integration expectations, testing obligations, and behaviors that must not be fabricated. |
| `ROADMAP.md` | Evidence-driven engineering backlog that tracks completed optimizations, next profiling priorities, gated work, and invariants without inventing feature-version milestones. |
| `CONTINUATION.md` | Durable development handoff for future sessions: repository workflow, completed optimization inventory, verified checkpoint, current priorities, engineering invariants, and maintenance checklist. |
| `AGENT_UPGRADE_GUIDE.md` | Version-by-version implementation playbook for coding agents. It explains the goal, target files, implementation sequence, invariants, regression tests, and acceptance criteria for the documented milestones from v3.1 through v4.7, with the later v4.8/v4.9 specifications maintained in their dedicated design documents. |
| `AGENT_INTEGRATION_V3.6.md` | Historical coding-agent integration guide for the v3.6 retrieval and learning-to-rank architecture. Retained for upgrade history and compatibility context, not as the current release specification. |
| `AGENT_INTEGRATION_V3.7.md` | Historical coding-agent guide for memory ingestion, source preservation, turn awareness, review lifecycle, incremental indexing, and strict knowledge access introduced around v3.7. |
| `AGENT_INTEGRATION_V3.8.md` | Historical integration guide for episode identity, geographic identity, separate visits, and country/location constraints. |
| `AGENT_INTEGRATION_V3.9.md` | Historical integration guide for character voice constraints, narrative causality, and perspective-safe causal recall. |
| `AGENT_INTEGRATION_V4.0.md` | Historical integration guide for the optional ColBERT/semantic retrieval lane and its TypeScript-to-Android boundary. It must not be read as proof that a host application has completed Android model integration. |
| `ANDROID_ON_DEVICE_V4.0.md` | Device-oriented design and implementation notes for the optional on-device semantic retrieval path, covering the Android runner, tokenizer contract, model artifacts, inference constraints, and verification limitations. |
| `KNOWLEDGE_ISOLATION.md` | Focused security and behavior contract for who may know a fact, including explicit witnesses, recipients, public visibility, narrator-only data, and the rule that scene presence alone does not grant knowledge. |
| `CONTRIBUTING.md` | Contributor workflow and coding expectations, including local checks, tests, documentation updates, and the requirement to preserve user source data. |
| `SECURITY.md` | Security reporting guidance and instructions for handling private roleplay content, secrets, local model files, and sensitive campaign data. |

## Design history, release notes, and provenance

| File | Description |
|---|---|
| `MEMORY_ENGINE_DESIGN_V3.7.md` | Historical architecture specification for source-preserving memory records, conservative turn parsing, awareness metadata, review lifecycle, and incremental memory indexing. |
| `MEMORY_ENGINE_DESIGN_V3.8.md` | Historical architecture specification for episodic memory and geographic identity, including distinct event instances at the same canonical location. |
| `MEMORY_ENGINE_DESIGN_V3.9.md` | Historical architecture specification for character voice, language competence, directed narrative causality, and guarded recall. |
| `MEMORY_ENGINE_DESIGN_V4.0.md` | Historical architecture specification for semantic retrieval and the optional ColBERT-based retrieval path. |
| `MODEL_LICENSE_AND_ATTRIBUTION_V4.0.md` | Model provenance and license/attribution notes for the optional semantic model artifact referenced by the v4.0 work. It is not a license for the overall repository. |
| `CHANGELOG.md` | Chronological record of implemented project changes, modules, behavior, tests, and stated verification limits across earlier development milestones. |
| `PERFORMANCE_NOTES.md` | Records implementation-level performance changes, the work they avoid, behavior-preservation boundaries, and which performance claims remain unmeasured. |
| `RELEASE_V3.7.md` | Historical v3.7 release summary describing memory intelligence, incremental index integration, and source-preservation guarantees. |
| `RELEASE_V3.8.md` | Historical v3.8 release summary describing episodic memory and geographic identity improvements. |
| `RELEASE_V3.9.md` | Historical v3.9 release summary describing character voice and narrative causality capabilities. |
| `RELEASE_V4.0.md` | Historical v4.0 release summary describing semantic retrieval scaffolding and Android integration boundaries. |
| `real-corpus-report.md` | Historical real-lorebook validation report. Records corpus measurements, extraction observations, the source hash observed during that run, and the tests reported at the time. It is evidence about that recorded run, not a promise that the lorebook is currently present or that every historical measurement has been rerun in CI. |

## Architecture and current technical documentation

| `tests/structured-memory-summary-v4.5.test.cjs` | Regression coverage for structured summary normalization, malformed-output fallback, Markdown provenance rendering, and review-state-safe grouping. |

| File | Description |
|---|---|
| `docs/AGENT_HANDOFF_PROMPT.md` | Copyable handoff prompt for another coding agent. It directs the agent to inspect the repository, follow the documented contracts, avoid assumptions, and report verifiable changes. |
| `docs/ARCHITECTURE.md` | High-level architecture map showing the main data flow between input parsing, memory/index layers, retrieval, filtering, context planning, and generation-time validation. |
| `docs/INTEGRATION_SPEC.md` | Host-application integration contract. Defines the engine boundary and the metadata the host must provide rather than assuming that the library can infer scene state or character knowledge. |
| `docs/ROLEPLAY_RUNTIME_INTEGRATION_V4.4.md` | v4.4 host-runtime contract for stable source IDs, idempotent ingestion, source-scoped removal, fictional scene-time anchors, review lifecycle, and single-source prompt injection. |
| `docs/RELATIVE_STORY_TIME_V4.2.md` | Technical specification for resolving relative story dates against the active fictional scene clock, including timezone-aware day windows and timeline retrieval behavior. |
| `docs/RETRIEVAL_EVALUATION.md` | Specification for labelled retrieval evaluation, ranking metrics, diagnostic interpretation, and the distinction between synthetic fixtures and real-corpus evidence. |
| `V4.9_ROLEPLAY_MODE.md` | v4.9 specification for campaign genre/purpose recognition, explicit mode switching, genre-specific presentation contracts, and snapshot compatibility. |
| `docs/LEXICAL_PRECISION_V4.3.md` | v4.3 design and behavior note for code-switched English morphology, conservative edit-distance typo recovery, query expansion diagnostics, reuse of existing modules, and regression coverage. |

## Core roleplay, memory, and retrieval implementation

| File | Description |
|---|---|
| `roleplayMode.ts` | Recognizes explicit session-level roleplay genre and purpose requests, selects a presentation contract, validates host-configured profiles, and prevents incidental scene vocabulary from switching campaigns. |
| `roleplayInput.ts` | Parses one roleplay turn into action, dialogue, and narration segments while retaining the original source text and offsets. Exposes query views so retrieval can search distinct parts of a turn without flattening the user's intent. |
| `scene.ts` | Shared date, time, place, scene-header, relative-time reference, planned-date, text-splitting, and token-estimation utilities used by indexing and retrieval. |
| `lang.ts` | Shared multilingual lexical analyzer. Performs Unicode-aware tokenization and folding, Indonesian affix stemming, English light stemming, Indonesian slang/canonical expansion, sentence-level language detection, and seeded Indonesian-English synonym vocabulary. |
| `androidNativeModelBridge.ts` | TypeScript bridge contract for Android-native EmbeddingGemma and Qwen inference over the loopback service. |
| `androidNativeModelBridge.test.ts` | Protocol, model availability, error, and embedding payload regressions for the native bridge. |
| `onDeviceDenseRetrieval.ts` | Optional dense semantic sidecar, EmbeddingGemma task prefixes, cosine candidate retrieval, and cross-encoder reranking orchestration. |
| `onDeviceDenseRetrieval.test.ts` | Vector validation, allow-list, reranking order, and dense sidecar bookkeeping regressions. |
| `onDeviceDenseEngine.test.ts` | Engine integration regressions proving externally ranked dense candidates still pass knowledge and geography gates. |
| `lorebookMetadataReview.test.ts` | Regression coverage for human-reviewed metadata overlays and immutable source text. |
| `lorebookStructure.ts` | Deterministically extracts typed lorebook metadata (category, explicit date/time, location, labelled participants, and labelled fields) and builds searchable metadata text/tags without rewriting source prose. |
| `lorebookStructure.test.ts` | Dependency-free regression checks for structured lorebook extraction, missing metadata, deterministic search text, and source preservation. |
| `lorebookSearch.ts` | Main local lexical retrieval engine. Builds an incremental inverted index, performs BM25-style scoring, entity/session/context weighting, stemming/slang/synonym/fuzzy expansion, phrase and proximity reranking, time/place relevance, optional vector fusion, MMR diversification, snapshots, and search diagnostics. v4.3 adds bounded typo recovery and auditable lexical expansion traces here. |
| `contextPlanner.ts` | Plans a bounded prompt context from ranked lorebook chunks, character profiles, assets, recent messages, and perspective constraints. Applies access and lifecycle filters; prioritizes canonical personal names, treats Indonesian `Mas`/`Abang` as honorifics rather than given names, and preserves speaker-specific non-stacked forms of address, enforces biological-parent and step-parent address semantics, and filters relationship facts by NPC knowledge. |
| `hybridRetrieval.ts` | Combines story-memory search, field-aware BM25F over structured catalog records, knowledge-graph expansion, and Reciprocal Rank Fusion before a heuristic or supplied LambdaMART reranker. Query-level rank evidence and per-field term frequencies are precomputed to avoid redundant scans. |
| `entityCatalog.ts` | Deterministic lorebook parser for character profiles and inventory/asset records. Separates identity by owner, organization/fleet scope, location, and evidence, and exposes catalog search/render helpers; extracts explicit biological parentage, step-parent, and positive co-residence links while preserving NPC knowledge boundaries and negated-clause distinctions. |
| `entityResolution.ts` | Canonical entity identity registry and speaker-specific address book. Resolves exact normalized names and curated aliases, reports ambiguity, and keeps forms of address separate from kinship or identity. |
| `knowledgeGraph.ts` | Structured graph of roleplay entities and evidence-backed relationships, supporting graph search and bounded query expansion without replacing explicit knowledge permissions. |
| `incrementalMemoryIndex.ts` | Synchronizes source-backed memory records into the lexical index using stable IDs and source/revision fingerprints. Handles incremental add/update/remove, derived `sourceId → memory IDs` reverse lookup, exact source-prefix listing for namespace refresh, snapshots, manifests, lifecycle filtering, and access-constrained retrieval. |
| `npcProfile.ts` | Universal, source-backed NPC identity profile registry. Stores personality, traits, values, motivations, fears, habits, emotional triggers, decision style, social behavior, boundaries, contradictions, relationship context, provenance, confidence, and review status; renders accepted profiles only for explicitly requested character perspectives. |
| `memorySummary.ts` | Defines the bounded structured-summary schema, normalizes generated JSON, preserves source/evidence/review metadata, renders grouped Markdown, and groups records by kind plus review status without deleting source records. |
| `memoryIntelligence.ts` | Converts roleplay messages into conservative memory candidates, records source/provenance and awareness metadata, scores importance, groups exact duplicates losslessly, suggests near duplicates for review, and renders source-backed memory text. |
| `roleplayMemoryEngine.ts` | App-facing orchestration facade. Coordinates ingestion, indexing, episodic memory, geographic identity, voice rules, causal memory, optional semantic search, scene-relative time, retrieval, and prompt context assembly. Lorebook namespace refresh uses the source-prefix reverse lookup; revision-scoped consolidation cache data includes duplicate-member and cluster-provenance lookups for reuse by context assembly. |
| `episodicMemory.ts` | Stores distinct event instances such as visits, trips, celebrations, and milestones separately from canonical places. Tracks event provenance, fictional time, review state, and explicit character access. Maintains a derived `memory ID → episode IDs` reverse lookup for targeted source-link detachment; episode search reuses prepared query tokens and clones only bounded results. |
| `geographicIdentity.ts` | Canonical geography registry and validation layer for countries and places. Enforces explicit identity constraints to prevent fuzzy substitutions such as confusing Sweden with Switzerland. |
| `countrySeedData.ts` | Seed data used to initialize the geography registry with canonical country identities, codes, and supported name variants. |
| `relativeStoryTime.ts` | Resolves relative Indonesian/English story-date expressions against an explicit active-scene anchor and timezone. Produces date ranges, unresolved-reference diagnostics, and prompt directives without using the computer clock as fictional time. |
| `temporalWorldState.ts` | Tracks durable world entities and time-scoped facts for characters, organizations, projects, places, scenes, situations, and assets, with provenance, review gating, planned/active/historical states, age derivation, historical lookup, activation, rollback, and persistence. |
| `narrativeContinuity.ts` | Maintains roleplay scene continuity, including character presence/activity, intentions, arrivals/departures, and rewind/replay-safe event state. |
| `narrativeCausality.ts` | Records and retrieves explicit reviewed causal links between narrative events. It does not infer causality from chronological order alone and applies character-perspective constraints. |
| `characterMind.ts` | Stores character-scoped subjective mental state such as beliefs, suspicions, goals, intentions, emotions, and opinions with provenance, confidence, and temporal validity. |
| `characterVoice.ts` | Stores speaker-specific voice, register, language competence, pronoun, and form-of-address constraints and validates generated dialogue against those profiles. |
| `socialRelations.ts` | Represents explicit directed social and kinship relationships independently from address terms; supports time-valid starts/ends and retained relationship history without automatic inverse or honorific-based kinship inference. |
| `familyRelationships.ts` | Provides directed family-relation helpers and explicit family canon, distinguishing biological parents, spouses, and derived parent-in-law relations. |
| `factReconciliation.ts` | Tracks competing source-backed claims, predicate scope/cardinality, temporal overlap, contradictions, explicit resolution/dismissal, and disputed-fact filtering without silently selecting truth. |
| `tests/context-assembly-scale.test.cjs` | Synthetic campaign-scale context regression covering deterministic source-memory selection, candidate exclusion, accepted world-fact rendering, and shared token-budget compliance. |
| `tests/context-consolidation-cache.test.cjs` | Regression coverage for duplicate-map cache invalidation after source insertion/removal, detached public consolidation output, and snapshot restoration. |
| `tests/episode-retrieval-detached.test.cjs` | Regression coverage for bounded episode search results, strict review/knowledge eligibility, deterministic ordering, and nested detached-output behavior. |
| `tests/context-consolidation-cache.test.cjs` | Regression coverage for duplicate-map cache invalidation after source insertion/removal, detached public consolidation output, and snapshot restoration. |
| `tests/episode-retrieval-detached.test.cjs` | Regression coverage for bounded episode search results, strict review/knowledge eligibility, deterministic ordering, and nested detached-output behavior. |
| `tests/geographic-sync-performance.test.cjs` | Regression coverage for detached geographic registry iteration, idempotent world-place synchronization, and preservation of pre-existing host-owned world entities. |
| `tests/hybrid-ranking-performance.test.cjs` | Synthetic Node regression tests for deterministic BM25F scoring and hybrid reranking feature output after query-level evidence reuse. |
| `learningToRank.ts` | Defines normalized retrieval feature vectors, heuristic scoring, LambdaMART training and inference, model validation/serialization, and ranking evaluation. A trained model is used only when the host supplies one. |
| `retrievalEvaluation.ts` | Computes Precision@K, Recall@K, reciprocal rank, nDCG@K, missed relevant IDs, unexpected top results, and macro summaries from human-labelled evaluation cases. It does not generate labels or change production ranking. |
| `semanticRetrieval.ts` | Optional token-vector/ColBERT-style MaxSim retrieval lane. Holds document/query vector contracts, bounded candidate scoring, and local index operations while remaining separate from the default lexical fallback. |
| `semanticFusion.ts` | Fuses lexical and semantic result lists by Reciprocal Rank Fusion so incomparable raw scores are not mixed directly. |
| `semanticEvaluation.ts` | Evaluates semantic retrieval results against relevance-labelled fixtures and reports ranking quality independently from the production lexical scorer. |
| `semanticModelConfig.ts` | Defines the semantic model and tokenizer configuration contract, including model identity and inference-relevant parameters expected by the semantic retrieval bridge. |
| `androidSemanticBridge.ts` | TypeScript boundary for preparing semantic query inputs and consuming on-device inference results while keeping platform-specific execution outside the core engine. |
| `index.ts` | Curated public TypeScript package entry point. Re-exports the app-facing engine, temporal world entities/facts, NPC evolution, social history, knowledge provenance, timeline, evaluation, and episodic APIs without ambiguous wildcard exports. |

## Android implementation and model tooling

| File | Description |
|---|---|
| `android/JinaColbertOnnxRunner.kt` | Kotlin ONNX Runtime inference runner for the optional ColBERT model path. Handles model/session invocation and token-vector output at the Android boundary; it still requires integration and benchmarking in a real Android application. |
| `android/TokenizerContract.kt` | Kotlin-side tokenizer/model-input contract that mirrors the expected query/document token preparation and special-token behavior for the Android runner. |
| `scripts/download_jina_colbert_int8.py` | Utility for retrieving the referenced quantized ColBERT model artifact and associated files. Model license and provenance must be checked against the dedicated attribution document. |
| `androidSemanticBridge.test.ts` | Regression tests for the TypeScript Android semantic bridge, including input/output contracts and error handling. |
| `scripts/repository-audit.cjs` | Repository integrity checker. Scans repository files for byte-identical duplicates and parses substantial TypeScript/JavaScript function bodies to detect repeated implementations. It is wired into the npm test workflow. |

## World and NPC evolution v4.7\n
| File | Description |
|---|---|
| `docs/WORLD_AND_NPC_EVOLUTION_V4.7.md` | Current v4.7 specification for world/project/scene/place evolution, NPC profile and relationship changes, knowledge provenance, fictional time, host integration, and review rules. |\n\n## Tests and demonstrations

| File | Description |
|---|---|
| `characterMindSocial.test.ts` | Tests character-specific mental-state privacy, subjective-belief handling, social/address semantics, persistence, and rewind behavior. |
| `entityResolution.test.ts` | Tests exact canonical/alias resolution, ambiguity, expected entity kinds, speaker-target address rules, forbidden terms, and persistence. |
| `episodicGeography.test.ts` | Tests distinct event episodes at shared locations, geographic identity constraints, country matching, and temporal/location recall behavior. |
| `factReconciliation.test.ts` | Tests conflict detection, temporal non-overlap, predicate cardinality, scoped claims, explicit resolution, dismissal, and persistence. |
| `learningToRank.test.ts` | Tests feature handling, heuristic ranking, synthetic LambdaMART training/inference, model serialization, and integration diagnostics. |
| `narrativeContinuity.test.ts` | Tests scene continuity, intention-versus-completion, movement/presence state, persistence, and rewind/replay safeguards. |
| `narrativeVoice.test.ts` | Tests character-specific language/register rules, honorific/address correctness, voice directive generation, and output validation. |
| `roleplayKnowledge.test.ts` | Tests strict roleplay knowledge boundaries, explicit witness/telling/reading grants, privacy, relationships, assets, history, multi-speaker audiences, persistence, and revocation/rewind behavior. |
| `roleplayMemoryEngine.test.ts` | Tests the app-facing facade for source-preserving ingestion, awareness metadata, lifecycle, importance, incremental synchronization, strict retrieval access, context construction, and persistence. |
| `contextAssemblyRegression.test.ts` | Portable TypeScript integration regression for revision-scoped context duplicate lookups, detached public consolidation results, source/snapshot invalidation, bounded detached episode retrieval, exact score/matched-field stability, episode reverse-link restoration, canonical-name prompt guidance, Indonesian kinship-address rules, and adoption/guardianship extraction plus prompt boundaries. |

| `roleplaySearch.realCorpus.test.ts` | Read-only integration test that accepts a path to the user's original lorebook, calculates its SHA-256, exercises parsing/catalog/retrieval/context planning, and verifies the source hash remains unchanged. It is not run by the default synthetic CI unless the source file is supplied explicitly. |
| `roleplaySearch.regression.ts` | Standalone TypeScript regression/demo program for date parsing, planned-versus-past date distinction, pathological chunk splitting, explicit slang token preservation, and bounded context planning. |
| `lorebookSearch.demo.ts` | Runnable demonstration and configurable benchmark harness for lexical retrieval, date/place awareness, generated large corpora, persistence/snapshot behavior, ordinary and strict episodic context assembly, structured BM25F, and hybrid retrieval/reranking. |
| `semanticEngine.test.ts` | Tests semantic retrieval engine integration contracts and behavior independent of a live Android device. |
| `semanticRetrieval.test.ts` | Tests token-vector indexing, MaxSim retrieval, candidate limits, and semantic index behavior. |
| `temporalWorldState.test.ts` | Tests planned/current world-state separation, activation, valid-time lookup, supersession, disputes, rollback, and persistence. |
| `tests/lexical-precision-v4.3.test.cjs` | v4.3 regressions for English morphology inside Indonesian-dominant sentences, mixed-language retrieval, typo correction, transposition, and query expansion diagnostics. |
| `tests/relative-story-time.test.cjs` | Node test suite for scene-relative date parsing, local-day boundaries, timezone handling, unresolved references, and timeline-window calculations. |
| `tests/retrieval-evaluation.test.cjs` | Node test suite for ranking metrics, graded nDCG behavior, duplicate-result handling, macro averages, and invalid parameters. |
| `tests/source-lifecycle-v4.4.test.cjs` | v4.4 regressions for stable-ID source replacement, idempotent source removal, preservation of unrelated records, and episode-link detachment. |
| `tests/npc-identity-v4.6.test.cjs` | v4.6 regressions for NPC profile dimensions, provenance, candidate gating, lorebook candidate extraction, persistence, and explicit directed relationships. |
| `tests/roleplay-mode-v4.9.test.cjs` | v4.9 regressions for D&D and modern CEO mode selection, explicit campaign switching, incidental-vocabulary stability, session bootstrap, and v5-to-v6 migration. |
| `tests/v4.7-world-and-npc-evolution.test.cjs` | v4.7 regressions for project phase history, age calculation/uncertainty, world review gates, personality evolution, relationship lifecycle, NPC knowledge provenance, and v5 context/snapshot persistence. |

## File-count and maintenance notes

The catalog is intended to be updated in the same commit whenever a file is added, removed, renamed, or changes its primary responsibility. Historical files remain documented rather than being silently deleted. No file should be renamed or removed merely to make the catalog look shorter.

The repository audit checks exact duplicate content and repeated substantial function bodies. It does not prove that two differently implemented functions are semantically equivalent; code review and focused tests are still required.

| `tests/identity-addressing-and-source-index.test.cjs` | Deterministic character-addressing, biological parentage, child-awareness, step-parent derivation, blended-household composition, co-residence, and NPC relationship-knowledge regressions. |
| `tests/roleplay-retrieval-quality.test.cjs` | Labelled synthetic retrieval-quality regressions for Indonesian-English code-switching, personal-name/address aliases, strict NPC knowledge isolation, repeated visits to one place, and exact fictional story-day filtering. Uses synthetic facts only and does not tune production ranking weights. |
