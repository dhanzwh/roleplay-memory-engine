# Unreleased

- Added optional EmbeddingGemma 2 + Qwen3-Reranker on-device retrieval contracts and Android native bridge. Dense candidates are fused only after the engine reapplies knowledge and geography gates; BM25F remains the fallback. Android weights are pinned, verified, downloaded on demand, and excluded from the default APK/Git history.
- Added human-reviewed lorebook metadata overlays with backup-before-edit, validation, derived-index refresh, and source-prose immutability. Metadata changes invalidate dense/ColBERT vectors for incremental re-embedding.

- Added deterministic structured lorebook extraction for every imported chunk. Each record derives a conservative category, normalized explicit date/time, explicit location, explicitly labelled participants, labelled key/value fields, and typed search tags while preserving the original prose unchanged. The extracted structure is persisted as first-class `MemoryRecord.lorebookStructure` metadata and deeply detached through index reads and snapshots.
- - Step-parent derivation now respects the explicit spouse role (`wife` versus `husband`) rather than assuming a biological father's spouse is always a stepmother. The step-parent's knowledge is propagated across the child's recorded biological-parent relationships, and the parser retains the actual affectionate address term from the same relationship statement.

- Added explicit biological-father parsing and direct child-to-parent address guidance: a known biological mother is addressed as `Mama`/`Ibu` (or the explicitly established maternal term), not `Tante`/`Aunty`; a biological father uses an established paternal form.
- Added conservative step-parent derivation from explicit parentage plus an explicit spouse relationship. The derived social parent remains non-biological, preserves co-residence and explicit affectionate forms such as `Bunda`, and does not overwrite the biological parent.
- Expanded blended-family regressions to keep six children distinct, preserve Nadia's five biological child relationships, identify Arkan's biological parents separately, and ensure the stepmother bond is not flattened. Parent and child are both included in the knowledge boundary when the child is explicitly told.

- Added typed `CharacterRelationshipFact` records to character profiles/catalogues, including biological parentage, co-resident household status, and optional `knownByCharacterIds` boundaries. Prompt rendering explicitly distinguishes a biological parent from an aunt/courtesy title or a non-biological household caregiver.
- The lorebook catalogue now extracts clear Indonesian/English biological mother/child statements and links both canonical character records; explicit wording that a child has been told/understands the relationship is preserved as a knowledge boundary.
- Added regressions for Arkan/Vanya-style biological parentage, Nadia-style non-biological co-resident caregiving, NPC knowledge isolation, and labelled retrieval paraphrases. Ranking weights were not changed.

- Added optional `CharacterRecord.addressing` metadata and passed it through catalog-backed profile planning, so speaker-specific forms such as family `Abang Dhanendra` and Javanese household staff `Mas Dhanendra` reach the prompt without becoming personal-name aliases.
- Added labelled retrieval-quality regressions for Indonesian-English code-switching, company/family fact retrieval, strict NPC knowledge, repeated visits, and exact story-day windows. These are synthetic relevance checks only; ranking weights remain unchanged.

- Added `IncrementalMemoryIndex.listRecordsBySourcePrefix()` and switched complete lorebook namespace refresh to matching source buckets instead of scanning the full campaign memory ledger. Prefix matching retains namespace boundaries and returns detached records in deterministic ID order.
- Character profiles now distinguish Indonesian kinship/honorific terms from personal names. Standalone `Abang`/`Mas` are excluded from personal-name alias activation; profiles containing these address terms receive explicit no-stacking guidance. Optional `addressing` metadata preserves speaker-specific forms such as family `Abang Dhanendra` and Javanese household staff `Mas Dhanendra` without combining them as `Mas Abang Dhanendra`.
- Added regressions for namespace-prefix isolation, Dhanendra's canonical identity, standalone honorific aliases, and distinct family/Javanese forms of address.

- Added a reverse `sourceId → memory IDs` lookup to the incremental memory index. Source-scoped list, replacement, and removal now inspect only the owning source bucket; record moves, batch deletion, and snapshot restoration keep the derived lookup synchronized.
- Added a reverse `memory ID → episode IDs` lookup so source-memory detachment visits only episodes that actually reference removed or replaced records. Event replacement, shared links, remaining links, and snapshot restoration rebuild the lookup safely.
- Strengthened character profile prompt rendering: canonical personal names are explicitly the default for ordinary reference and familiar direct address, while roles/titles are descriptors and should not become repetitive stock vocatives. Role/title cues such as `CEO` can activate the matching character profile even when the user's latest scene text omits the personal name, ensuring the guidance actually reaches the prompt. Added a Dan / CEO-Founder role-only activation regression.
- Added source-index lifecycle regressions for source moves, scoped deletion, snapshot restoration, multiple episodes sharing one memory link, and unrelated-event preservation.

- Extended the existing synthetic benchmark to configurable memory scales and query sets, including ordinary context, strict NPC-permission context with episodes, isolated strict memory/episode retrieval, structured BM25F, and hybrid reranking. The performance workflow runs on relevant engine-source changes and uploads a report artifact.
- Cached exact-duplicate membership and cluster-provenance lookup maps with the consolidation result for each source-ledger revision. Public `consolidate()` results remain detached from internal cache state.
- Reduced episode-search copy work by cloning only the bounded sorted result set, while keeping returned episode objects and nested arrays detached from the internal ledger.
- Prepared episode query normalization/tokenization once per scan and reused a token `Set` for field overlap checks, retaining the raw query for explicit participant-ID matching.
- Cached normalized episode record fields/tokens in a WeakMap keyed by private immutable-by-replacement ledger records; same-ID episode replacement obtains a new cache entry and is regression-tested.
- Added portable TypeScript regression coverage for context-cache invalidation, public-result mutation, snapshot restoration, episode limits, knowledge/review eligibility, deterministic order, detached results, score/diagnostic stability, and same-ID episode replacement.
- Recorded Node 22.24.0 benchmark evidence: strict episode retrieval measured 0.152 ms median at 2,500 memories/250 episodes after per-record field caching. Hosted-runner variance remains visible, so no stable percentage speedup or device-level benefit is claimed.
# Unreleased engineering improvements

- Added a manually triggered GitHub Actions performance workflow for running the full deterministic retrieval, snapshot, context-planner, and campaign-scale context benchmark harness outside normal regression CI.

- Added a deterministic campaign-scale context regression with 160 synthetic source memories and 36 accepted world facts, verifying repeatable selection, candidate exclusion, and the shared token budget.

- Extended the existing large-corpus demo harness with deterministic RoleplayMemoryEngine context-assembly workloads at 250, 1,000, and 2,500 source memories plus 320 world facts; reports cold and warmed latency, candidate/selection counts, token-budget checks, Node version, and optional post-GC heap delta without timing-based CI thresholds.

- Reused one detached accepted-entity list across world-evolution mention matching, long-lived project selection, and final entity selection instead of cloning and sorting the full accepted registry three times.

- Reduced world-evolution prompt rendering from repeated per-entity scans of the full fact list to one pass that groups accepted current and planned facts by subject, preserving deterministic fact order and review-state filtering.

- Avoided full geographic-registry snapshot creation during each roleplay context build by adding ID-only registry iteration; world-place synchronization now clones location details only for missing entities and uses an allocation-free entity-existence check and preserves host-owned entities.
- Added regression coverage for detached geographic iteration, idempotent place synchronization, and protection of pre-existing world entities.

- Reduced repeated work in hybrid second-stage ranking by preparing character/asset aliases, graph labels, and query phrases once per query; each candidate's text is normalized once before phrase evidence checks.
- Reworked BM25F field scoring to precompute per-document field term frequencies and lengths, replacing repeated token-array scans with map lookups while preserving the existing formula and ranking behavior.
- Removed repeated rank-object enumeration during Reciprocal Rank Fusion by tracking each candidate's best rank directly; preserved score contributions and earliest-ranked item selection.
- Added a deterministic regression test for structured-entity and exact-phrase ranking features. Ranking weights, candidate eligibility, permission gates, and persisted data are unchanged.

# Earlier milestone: Campaign Genre, Purpose & Presentation Recognition

- Added deterministic, explicit-intent genre/purpose detection and session-scoped presentation profiles.
- Added D&D tabletop, modern simulation, mystery investigation, and general genre-narrative prompt contracts.
- Prevented incidental in-world vocabulary from switching an active roleplay mode; added explicit mode replacement and host bootstrap.
- Persisted the active mode in snapshot schema v6 and preserved v1-v5 migration without assigning legacy sessions an inferred mode.
- Added regression tests for D&D/modern switching, campaign bootstrap, false-positive avoidance, and snapshot compatibility.
- the presentation milestone selects presentation only; tabletop rules and action adjudication remain future work.

# Earlier milestone: World State Grounding & Scene Causality

- Added source-backed environmental activity records on the existing temporal world-state ledger; no parallel store or snapshot migration.
- Added exact location scoping, time-valid states, review gates, and explicit observation modalities/channels.
- Added phone-audibility provenance so on-site sounds are not automatically narrated through calls.
- Integrated fail-closed environmental grounding and added operational-district/active-expansion regressions.
- Preserved v1-v5 snapshot compatibility and immutable lorebook storage.

# Earlier milestone: World, NPC & Knowledge Evolution

- Extended the existing temporal world-state engine with persistent entity identities for characters, organizations, projects, places, scenes, situations, assets, and events.
- Added reviewable, time-scoped world facts for current/planned/historical state transitions. Projects and other durable entities can progress without overwriting earlier phases.
- Added exact-DOB and birthday-aware age derivation; age-only anchors remain explicitly uncertain when the birthday is unknown.
- Added reviewed NPC profile evolution with fictional effective intervals, plus historical start/end lifecycle for existing explicit social-relationship edges.
- Added per-NPC epistemic provenance for timestamped events/utterances, witnesses, tellings, reports, rumors, and inferences. Reports, inferences, and tellings validate what the source knew at the time; historical retrieval fails closed for undated private grants and future events.
- Integrated world state and knowledge ledgers into token-budgeted roleplay context while keeping identity injection separate from private event-knowledge permissions.
- Upgraded campaign snapshots to v5 with backward-compatible v1-v4 migration; world, NPC profile, social, and knowledge sidecars persist independently.
- Added host APIs and integration docs. The lorebook remains immutable; live session entities still need to be registered by the host/agent.
- Added v4.7 regression tests for project history, age, review gates, personality evolution, relationship lifecycle, knowledge provenance, and snapshot/context restoration.

# Earlier milestone: Individual NPC Identity & Relationship Graph

- Added a universal, source-backed NPC profile registry for personality, traits, values, motivations, fears, habits, emotional triggers, decision style, social behavior, boundaries, contradictions, and relationship context.
- Added accepted-profile-only prompt rendering. Missing or candidate profiles explicitly prohibit invented stable personality facts.
- Integrated the existing social relationship graph into engine snapshots and perspective-scoped context; relationship edges remain explicit and directed, while address terms never create kinship.
- Added backward-compatible v3.7-v4.5 snapshot migration to empty NPC profile and relationship stores.
- Added regression tests for profile individuality, provenance, review gating, persistence, and explicit relationship direction.

# Earlier milestone: Structured Memory Summaries & Reviewable Grouping

- Added a bounded structured-summary schema with category sections, provenance, evidence class, and review status.
- Added stable Markdown rendering and grouping by memory kind plus review status.
- Preserved legacy plain-text summary fallback and kept generated claims in candidate state.
- Added regression tests for normalization, malformed JSON, rendering, and review-state separation.

# Changelog

## Unreleased

- Added conservative Indonesian/English extraction for explicit adoptive parent-child and legal guardian/ward relationships. Adoptive parentage is typed separately from biological parentage; legal guardianship is not promoted to parenthood. Mirrored facts retain explicit child-awareness boundaries, and prompt context gives adoptive parents appropriate maternal/paternal address guidance without inventing parentage for guardians.
- Added parser and prompt regressions covering a child with both an adoptive mother and biological father, a separate legal guardian relationship, mirrored records, and explicit knowledge boundaries.
- Expanded explicit shared-parent parsing for Indonesian/English sentence variants (including a parent having a child with another named parent and a child described as the biological child of both); spouse-role derivation now preserves a wife as stepmother and a husband as stepfather regardless of the biological parent's gender.

## Earlier milestone: Host Runtime Integration & Memory Lifecycle

- Added source-scoped `RoleplayMemoryEngine.removeSource()` for idempotent message deletion and rewind without deleting unrelated source records or episode identities.
- Documented stable source-ID ingestion, same-ID replacement, completion-only assistant ingestion, candidate review defaults, and explicit attribution requirements.
- Added v4.4 integration guidance for authoritative fictional scene-time anchors and explicit shadow/V4 prompt modes that prevent duplicate memory-block injection.
- Added source lifecycle regression tests for replacement, idempotent removal, and episode-link detachment.
- Kept the existing ingestion, knowledge-isolation, episodic, timeline, and retrieval implementations as the canonical components; no parallel memory engine or retriever was introduced.
- The original lorebook remains read-only and outside the repository.

## Earlier milestone: Lexical Precision + Repository Integrity

- Extended the existing multilingual analyzer so English light-stemming variants are added inside Indonesian-dominant, code-switched sentences while preserving exact surface tokens.
- Replaced the raw-character fuzzy similarity calculation with trigram candidate generation followed by bounded optimal-string-alignment edit distance, including adjacent transpositions.
- Tightened fuzzy expansion defaults to a 0.75 normalized similarity threshold and a 0.45 contribution weight; shorter tokens are limited to one edit and longer tokens to two edits.
- Added query-side `lexicalExpansions` diagnostics to search debug output, identifying indexed exact, stem, slang, synonym, synonym-stem, and fuzzy terms with their weights.
- Added v4.3 regression tests for mixed-language stemming, retrieval from Indonesian-English code-switching, short-name typo recovery, and adjacent transposition handling.
- Added `scripts/repository-audit.cjs` and `npm run audit:repo` to detect byte-identical files and repeated substantial TypeScript/JavaScript function bodies.
- Refactored identical numeric-sequence comparison bodies in `semanticRetrieval.ts` into one `sameSequence()` helper after the new repository audit identified the duplication.
- Added `FILE_CATALOG.md` with an individual responsibility description for every repository file and documented the v4.3 behavior in `docs/LEXICAL_PRECISION_V4.3.md`.
- Updated npm package version to 4.3.0 and made the repository audit run before the build and synthetic Node tests.
- Kept the original lorebook read-only and outside the repository; this release does not rewrite, normalize, or import the source corpus.

## Earlier milestone: Narrative Continuity Engine

- Added `narrativeContinuity.ts` for scene state, character presence/activity, pending intentions, explicit departures/arrivals, event persistence, and rewind/replay.
- Added conservative roleplay turn hints while retaining the original input and action/dialogue/narration segmentation.
- Added `familyRelationships.ts` with directed biological/adoptive parent, spouse, and derived parent-in-law relations.
- Added explicit family canon: Bapak and Ibu are Dhanu's biological parents; Hermawan and Citra are Nadia's parents and Dhanu's parents-in-law.
- Added prompt-ready family canon rendering to guard against incorrectly calling Dhanu `menantu` when referring to Bapak or Ibu.
- Added regression tests for intention-vs-completion, departure-vs-arrival, scene rewind, persistence, and biological-parent/in-law distinction.
- Original lorebook remains outside the package and unchanged.

## Earlier milestone: Temporal Intelligence + World State

- Added `temporalWorldState.ts` with valid-time and recorded-time tracking, provenance, confidence, planned/active/superseded/cancelled/disputed states, historical queries, event audit records, JSON persistence, and rollback/replay.
- Added explicit plan activation so future intentions do not mutate current world truth until the host application confirms completion.
- Added atomic fact supersession so a new job, residence, ownership, or other single-valued state can replace an old fact while preserving the old valid-time interval.
- Added disputed-fact handling so conflicting claims remain auditable without silently becoming confirmed current truth.
- Added `temporalWorldState.test.ts` for planned-versus-current state, activation, historical lookup, supersession, persistence, rollback, and dispute handling.
- Added v3.2 integration and limitation documentation to the README.
- Kept all existing v3.1 modules unchanged; the new engine is a separate module and does not modify the immutable source lorebook.
- Applied explanatory line comments to every executable line in the newly added TypeScript module and test file.

## Earlier milestone: Character Mind & Social Relationship Semantics

- Added `characterMind.ts` for character-specific memories, beliefs, suspicions, goals, intentions, emotions, and opinions.
- Mind records carry provenance, confidence, story-time validity, status, and rewindable source-event IDs.
- Character mind queries require an explicit character ID and never return another character's private mental records.
- Beliefs and suspicions are rendered as subjective, not as objective world truth.
- Added `socialRelations.ts` to separate explicit kinship/social relations from forms of address.
- Indonesian address terms such as `Mas`, `Mbak`, `Kak`, `Bang`, `Om`, and `Tante` are stored as address usage only and never create biological or adoptive kinship edges.
- Added explicit Dhanu/Satria/Siska canon: Satria is Dhanu's friend, CLO, trusted aide/right-hand man, and Siska's older brother; Siska is Dhanu's college friend; Satria is not Dhanu's biological brother; Dhanu addresses him as `Mas Satria`.
- Added `characterMindSocial.test.ts` for privacy, subjective-belief semantics, address/kinship separation, persistence, and rewind behavior.

## Earlier milestone: Advanced Entity Resolution + Speaker-Specific Addressing

- Added `entityResolution.ts` with canonical identity registration, explicit alias handling, honorific-aware exact matching, type constraints, confidence tracking, ambiguity reporting, and JSON persistence.
- Added `SpeakerAddressBook` so address terms are scoped to an ordered speaker-target pair rather than becoming global aliases of a person.
- Added per-speaker preferred, allowed, forbidden, and unlisted address assessments with explicit correction suggestions.
- Added separate prompt rendering for one speaker or multiple possible speakers, preventing an NPC from inheriting another NPC's forms of address.
- Seeded Dhanu-to-Hermawan addressing as `Papah Hermawan` (preferred) and `Papah` (allowed); seeded Satria-to-Hermawan addressing as `Pak Hermawan` (preferred) with `Papah` and `Papah Hermawan` explicitly forbidden.
- Added the explicit `REPORTS_TO` relationship from Satria to Hermawan because the user identified Hermawan as Satria's boss.
- Preserved the v3.3 `Mas Satria` identity resolution while keeping `Mas` as address language rather than kinship evidence.
- Added regression coverage for address isolation, identity ambiguity, shared-address ambiguity, professional versus familial address, prompt rendering, and persistence.
- Added explanatory comments to every executable line in the new TypeScript module and test file.
- Kept the original lorebook and all prior modules unchanged.


## Earlier milestone: Corrected Hermawan speaker-specific family addresses

- Updated Dhanu's Hermawan rule: `Papah Hermawan` remains preferred and `Papah` remains allowed.
- Added Nadia-to-Hermawan `Papah` as Nadia's daughter-to-father address.
- Added Mami Citra-to-Hermawan `Papah` as affectionate spouse/family language for Nadia's father figure; it does not assert that Hermawan is Citra's father.
- Kept Satria-to-Hermawan `Pak Hermawan` preferred and `Papah` variants forbidden.
- Added explicit Hermawan/Nadia and Citra/Nadia parent edges, Citra/Hermawan spouse edges, and Dhanu/Nadia spouse edges to the social canon.
- Added regression coverage for Nadia and Citra target resolution, prompt rendering, and the distinction between Citra's spouse relationship and her address vocabulary.

## Earlier milestone: Contradiction Detection & Fact Reconciliation

- Added `factReconciliation.ts` with provenance-backed claims, scoped assertions, predicate cardinality, valid-time overlap checks, open conflict records, explicit claim selection, false-positive dismissal, query filtering, prompt rendering, and JSON persistence.
- Added conservative built-in single-valued predicate rules while requiring callers to declare unknown predicate cardinality before automatic conflict detection.
- Kept world facts, character beliefs, rumors, and plans in separate scopes so subjective knowledge does not overwrite objective state.
- Withheld claims participating in unresolved contradictions from ordinary prompt retrieval and emitted explicit warnings instead of silently selecting a value.
- Preserved rejected and superseded claims for audit rather than deleting source history.
- Added `factReconciliation.test.ts` for contradiction detection, temporal non-overlap, multi-valued relations, scope isolation, explicit resolution, false-positive dismissal, and persistence.
- Added explanatory comments to every executable line in the new module, new test file, and v3.4 relationship patch.
- Kept the original lorebook immutable and outside the package.


## Earlier milestone: Advanced Retrieval & Learning-to-Rank

- Added `learningToRank.ts` with a normalized ranking feature schema, readable heuristic weights, dependency-free LambdaMART training, inference, JSON model validation/serialization, and nDCG@5/nDCG@10/MRR evaluation.
- Added a second-stage reranker after BM25F, graph/entity expansion, roleplay facet searches, and RRF. The default heuristic mode works without labels; the LambdaMART mode requires a real trained model supplied by the app.
- Added ranking signals for RRF agreement, lexical/semantic evidence, entity/graph mentions, current scene place, temporal proximity, recency, future-event penalties, roleplay-facet agreement, phrase matching, freshness, and a mild chunk-kind prior.
- Preserved the hard knowledge permission gate before candidate retrieval and feature extraction. Ranking scores never grant access to private lore or character knowledge.
- Added `captureRankingDiagnostics` to `planContext()` so the app can obtain permission-filtered chunk IDs and feature vectors for human relevance labelling without duplicating private memory text.
- Added `createLTRTrainingRows()`; unlabelled candidates are skipped rather than silently labelled irrelevant, preventing accidental feedback-loop training.
- Added `learningToRank.test.ts` for synthetic LambdaMART training/inference, model JSON round-trip, context-planner diagnostics, and strict permission isolation.
- Documented AI-agent-oriented integration steps, offline feedback collection, query-level train/validation splits, model loading, and the distinction between the ready heuristic baseline and a genuinely trained LambdaMART model.
- Kept the original lorebook read-only and outside the package; real-corpus evaluation was not run because the source lorebook was not included in the uploaded v3.5 archive.


## Earlier milestone: Roleplay Memory Intelligence Engine

- Added `memoryIntelligence.ts` with exact-source memory records, roleplay-turn awareness frames, conservative bilingual memory-kind cues, deterministic importance scoring, lossless exact-duplicate grouping, review-only near-duplicate suggestions, exact-text prompt rendering, and non-cryptographic change fingerprints.
- Added `incrementalMemoryIndex.ts` to synchronize memory records by stable source/revision fingerprints, incrementally update the existing `LorebookSearch`, remove stale records per source, enforce review lifecycle and strict per-character access, and persist/verify derived index manifests and snapshots.
- Added `roleplayMemoryEngine.ts` as the host-app facade for ingesting user/assistant turns, importing immutable lorebook chunks, reviewing records, analyzing turns, consolidating, searching, building standalone context, and serializing campaign memory state.
- Integrated the accepted-memory lifecycle filter into `contextPlanner.ts` so a shared-index plan excludes candidate, disputed, rejected, and archived memory records from ordinary roleplay prompts; the pre-existing knowledge authorization gate remains authoritative.
- Preserved the distinction between importance, confidence, review status, temporal validity, and access permission. Ranking or importance never grants truth or NPC access.
- Preserved the distinction between speaker, addressee, scene presence, actual audience, entity mention, and explicit recognition. The engine reports missing or ambiguous metadata rather than guessing.
- Kept exact duplicates lossless: all source records remain in the ledger, and non-identical near duplicates are only review suggestions.
- Added incremental source updates so one changed message does not require rebuilding the full lorebook index. The original lorebook remains read-only and outside the package.
- Added `roleplayMemoryEngine.test.ts` covering realistic action/dialogue ingestion, exact source preservation, audience/recognition boundaries, entity alias ambiguity, importance scoring, lossless consolidation, strict access, lifecycle filtering, incremental synchronization, shared `planContext()` integration, lorebook import, and persistence.
- Added `AGENT_INTEGRATION_V3.7.md` and `MEMORY_ENGINE_DESIGN_V3.7.md` for coding-agent integration, architecture, privacy constraints, performance profile, and inference limitations.
- Added explanatory comments to every executable line in all newly added/modified TypeScript modules and the new test file.
- Verified strict TypeScript compilation and nine non-real-corpus regression test programs. The real-corpus integration test was not run because the original lorebook was not included in the uploaded v3.6 archive.

## Earlier milestone: Episodic Memory & Geographic Identity

- Added `episodicMemory.ts` to store one stable event record per visit, journey, celebration, milestone, or other occurrence, separate from the canonical location identity.
- Added a conservative local candidate extractor that can split honeymoon and birthday cues into distinct candidate event IDs while preserving exact evidence text. Candidates remain unapproved and unknown until reviewed.
- Added `episodeId` to source memory records, exact duplicate identity keys, and incremental-index fingerprints so memories attached to separate visits are never consolidated together.
- Added `geographicIdentity.ts` and an offline ISO country/territory seed list with canonical ISO alpha-2 IDs, exact country names, formal names, and a small reviewed demonym set.
- Added exact location hierarchy and descendant expansion so queries for a region can retrieve events attached to its registered child locations.
- Added country and location filters to episodic retrieval, plus post-retrieval country filtering on ordinary BM25 memory hits.
- Added compact country-lock rendering and generated-output validation so a Sweden-only context rejects Switzerland / Swiss substitutions unless the user explicitly permits both countries.
- Added location-to-country inference only when the host supplies an exact registered location ID.
- Expanded campaign snapshots to version 2 and retained compatibility with v3.7 version-1 snapshots.
- Added agent integration and architecture documentation, including BM25 failure-mode analysis and host-app validation requirements.

## Earlier milestone: Character Voice & Narrative Recall

- Added `characterVoice.ts` for character-specific language fluency, permitted code-switching, prohibited languages, scene-sensitive register, and pair-specific pronouns/address forms.
- Seeded the explicitly supplied Satria rules (`saya/Pak Dhanu` for professional scenes; `saya/kamu` or `Dhan` for daily scenes; no `gue/lu`) and Pak Ujang rules (Indonesian/Sundanese allowed; Javanese prohibited).
- Added output checks for configured forbidden forms, common Javanese markers, unsupported language requests, and missing voice profiles.
- Added `narrativeCausality.ts` for directed event-to-event links with candidate, accepted, disputed, rejected, and retracted lifecycle states.
- Added reviewer-gated causal confirmation, bounded recall, per-NPC event access filtering, and rollback of links touching rewound episodes.
- Integrated voice directives, voice validation, causal-link APIs, and opt-in causal recall into `RoleplayMemoryEngine`.
- Advanced campaign snapshot schema to version 3 with migration support for v3.8 and v3.7 saves.


## Earlier milestone: Indonesian Multilingual ColBERT Semantic Retrieval

- Added an optional Jina-ColBERT-v2 semantic retrieval lane with an Android ONNX Runtime bridge and a third-party dynamic-weight INT8 derivative.
- Added exact model and tokenizer artifact hashes, a checksum-verifying downloader, and CC BY-NC 4.0 personal non-commercial attribution notes.
- Added a Jina-specific tokenizer contract pinned to upstream `artifact.metadata`: `[QueryMarker]`, `[DocumentMarker]`, fixed 32-position `[MASK]` query expansion with mask-token attention, 300-token reference document length, punctuation-aware document scoring, and 128-dimensional output.
- Kept a deliberate 256-token document limit for the Android memory profile, separate from Jina's 300-token reference setting, and added a fail-closed tokenizer-marker validation method.
- Added contiguous INT8 token-vector storage, float32 per-token scales, centroid shortlisting, token-level MaxSim, and a compact RPMI binary sidecar.
- Added BM25F/ColBERT reciprocal-rank fusion, Indonesian/English retrieval metrics, and episode-grouped evaluation splits.
- Added hard source-memory allowlists, character knowledge checks, country identity constraints, and episode identity filters before semantic scoring.
- Added a native Android-to-TypeScript adapter that indexes changed records sequentially and falls back explicitly to BM25F when model inference is unavailable.
- Verification: strict TypeScript compilation and 14 non-real-corpus test programs passed. The model weights were not downloaded or executed, Android/Kotlin Gradle compilation and tokenizer parity were not run, the POCO Pad was not benchmarked, and the real lorebook was not available for a corpus integration run.

 
## Earlier milestone: Scene-Relative Timeline, Retrieval Evaluation & Observability

- Added scene-anchored relative date resolution for English and Indonesian expressions including yesterday, day before yesterday, tomorrow, day after tomorrow, kemarin lusa, lusa, and besok.
- Added explicit calendar-label resolution such as "Sunday 12th" against the active scene month/year.
- Added timezone-aware half-open calendar-day ranges and protection against falling back to the machine clock.
- Integrated timeline retrieval into RoleplayMemoryEngine.buildContext(), including a bounded nearby-day window when the latest turn does not repeat a date.
- Added compatibility matching for episodic records that have a human-readable timeLabel but no numeric story timestamp.
- Preserved event review state, geography filters, and strict per-character knowledge checks before timeline results enter the prompt.
- Added relative-day annotations and a scene timeline directive to prompt context.
- Added retrieval diagnostics for lexical/timeline candidate counts, merged events, resolved references, and exact dates searched.
- Added deterministic Precision@K, Recall@K, MRR, and nDCG@K evaluation utilities.
- Added synthetic regression tests for date arithmetic, timezone boundaries, the Sunday 12th / Tuesday 14th Marriott scenario, and Nadia's event-knowledge isolation.
- Added npm build/check/test scripts, GitHub Actions CI, contribution guidance, security guidance, and maintained project documentation.
- Verification: GitHub Actions CI passed strict TypeScript type-check, TypeScript build, and all 14 synthetic regression tests. No real lorebook, host application, Android device, or model runtime was tested.
