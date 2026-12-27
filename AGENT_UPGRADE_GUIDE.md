# Agent Upgrade Playbook

## Purpose and authority

This document tells a coding agent how to implement or integrate each historical upgrade milestone in the Roleplay Memory Engine. It is an implementation playbook, not a claim that every historical feature is currently wired into the user's host application.

**Read first, in this order:**

1. `AGENT_TASK.md` for the global mission, roleplay canon, source integrity, and safety boundaries.
2. `docs/INTEGRATION_SPEC.md` for the host/application boundary.
3. `FILE_CATALOG.md` for the responsibility of every repository file.
4. The exact version section below.
5. The matching historical integration/design document listed for that version.
6. The current implementation and tests before editing anything.

The GitHub repository `dhanzwh/roleplay-memory-engine`, branch `main`, is the canonical engine source. Do not treat an old attached ZIP, copied source folder, or generated build output as authoritative when it differs from this repository.

## Critical operating rules

### Implement only the requested milestone

When asked to implement a version:

- Identify the exact target version and read only that section plus its dependencies.
- Treat earlier versions as prerequisites and existing code, not as a checklist to reimplement.
- Inspect current files, exports, tests, commit history, and package version before writing.
- Reuse the existing implementation where it already satisfies the requirement.
- Report a missing implementation instead of filling gaps with invented code or documentation-only claims.
- Do not silently fold unrelated future features into the requested upgrade.
- Do not create a new version number, release note, feature flag, migration, or public API unless the requested scope requires it.
- If a version is not listed below, do not infer its design from adjacent versions. Ask the repository owner or report that its specification is missing.

### Prevent duplicate files and duplicate code

Before adding a file:

1. Search the entire repository for an existing file with the same responsibility.
2. Check the export surface and imports for an existing implementation.
3. Extend the existing module when the responsibility is already owned by that module.
4. Add a new module only when it has a distinct, non-overlapping responsibility and a clear public/internal boundary.
5. Update `FILE_CATALOG.md` in the same change.

Before adding code:

- Search for existing functions, types, constants, schemas, tests, and helpers with the same responsibility.
- Do not copy a helper into a second module just to avoid an import.
- Do not create a second tokenizer, alias resolver, fuzzy matcher, chronology parser, permission system, evaluation metric, or persistence schema when an existing module owns that behavior.
- Reuse one canonical type or function. Add a thin adapter only when two external interfaces genuinely differ.
- Do not add duplicate exports to `index.ts`.
- Do not retain dead experimental copies after replacing an implementation. Explain and remove only the code that is truly obsolete, while preserving public compatibility where required.
- Keep tests focused on behavior. Do not duplicate an existing test suite under a new filename without a new regression scenario.

Run:

~~~bash
npm run audit:repo
npm run check
npm test
~~~

The repository audit detects byte-identical files and repeated substantial TypeScript/JavaScript function bodies. It is a guardrail, not a semantic-equivalence proof. Review similarly behaving functions manually. CI must pass before calling the change complete.

### Immutable lorebook contract

The user's original lorebook is read-only source material. Never edit, normalize, rewrite, split, reorder, clean, re-encode, or overwrite it. Store indexes, derived metadata, aliases, embeddings, event memories, caches, and reports separately.

When the original lorebook is available for a test, record byte size and SHA-256 before the test and compare them afterward. Never claim source integrity was verified when the source was unavailable.

### Preserve epistemic and narrative constraints

- Retrieval similarity is not proof of identity, truth, causality, event completion, or character knowledge.
- Hard eligibility/permission gates must run before pseudo-relevance feedback, ranking, context assembly, or prompt rendering.
- Presence in a scene does not imply that an NPC witnessed every action or heard every line.
- A plan is not a completed action. A date attached to a plan is not automatically an event date.
- A canonical place and an individual visit/episode are separate identities.
- A form of address such as `Mas`, `Mbak`, `Kak`, `Bang`, or `Papah` does not by itself establish biological kinship.
- Chronological order does not establish causal direction.
- Preserve exact source text, provenance, unresolved ambiguity, and review state.
- Do not make every NPC use the same language, register, or form of address.

## Version-by-version implementation instructions

## v3.1 — Narrative Continuity Engine

**Goal:** Keep the live scene state coherent across turns without converting intentions into completed world events.

**Read:** `MEMORY_ENGINE_DESIGN_V3.7.md` for the later source/awareness constraints and the v3.1 section in `CHANGELOG.md`. The original dedicated v3.1 design document is not currently listed in the repository.

**Primary files:** `narrativeContinuity.ts`, `roleplayInput.ts`, `familyRelationships.ts`, `roleplayMemoryEngine.ts`, and their existing tests.

**Agent steps:**

1. Inspect the current scene and turn-state types before creating new ones.
2. Parse the roleplay input into narration/action and spoken dialogue while preserving the original string and source offsets.
3. Track scene state, character presence/activity, explicit arrivals/departures, pending intentions, and replay/rewind boundaries.
4. Keep planned actions distinct from confirmed completion. Words such as `mau`, `akan`, `ingin`, `berencana`, and `going to` must not mutate completed world state.
5. Model family relationships as directed relationship facts. Do not infer kinship from an honorific.
6. Persist enough state to resume and rewind without silently overwriting history.

**Required tests:** narration versus dialogue, intention versus completion, planned departure versus confirmed arrival, scene rewind/replay, persistence round trip, and biological-parent versus parent-in-law distinction.

**Acceptance:** a new turn may update the current scene only when the input or host event explicitly establishes that update. Unresolved presence and audience facts remain unknown.

## v3.2 — Temporal Intelligence + World State

**Goal:** Track facts through fictional time, separately from the time the database received them.

**Primary file:** `temporalWorldState.ts`.

**Agent steps:**

1. Use explicit valid-time intervals for when a fact applies in the fictional world.
2. Store recorded/transaction time separately as provenance about when the application learned the fact.
3. Model planned, active, superseded, cancelled, and disputed states as the existing schema requires.
4. Require explicit activation before a plan becomes current world truth.
5. When a single-valued fact changes, close the old validity interval and preserve the historical record.
6. Keep unresolved conflicting claims auditable. Do not choose a winner solely from recency or retrieval score.
7. Implement persistence, rollback, and replay from source-backed events.

**Required tests:** future plan not current, explicit activation, historical lookup, atomic supersession, temporal non-overlap, conflict/dispute handling, rollback, and persistence.

**Acceptance:** queries at different fictional dates return the correct historical fact. A future plan never appears as completed current state before activation.

## v3.3 — Character Mind & Social Relationship Semantics

**Goal:** Represent private subjective states and explicit social relationships without leaking one character's mind to another.

**Primary files:** `characterMind.ts`, `socialRelations.ts`, `familyRelationships.ts`.

**Agent steps:**

1. Use stable character IDs and require an explicit perspective character for private mind queries.
2. Represent beliefs, suspicions, goals, intentions, emotions, and opinions as subjective records, never as objective world facts.
3. Attach provenance, confidence, temporal validity, status, and source-event references.
4. Separate kinship/social graph edges from address vocabulary.
5. Keep shared or public facts separate from character-private thoughts.
6. Make rewind/replay affect mind state only through its source-event and temporal rules.

**Required tests:** cross-character mind isolation, subjective belief rendering, address term not creating kinship, persistence, and rewind behavior.

**Acceptance:** Nadia's belief or suspicion cannot be surfaced as another NPC's private thought unless an explicit knowledge-transfer rule allows it.

## v3.4 — Advanced Entity Resolution + Speaker-Specific Addressing

**Goal:** Resolve mentions to canonical identities and enforce address rules for a particular speaker-target pair.

**Primary file:** `entityResolution.ts`. Reuse `socialRelations.ts`.

**Agent steps:**

1. Register stable entity IDs, canonical names, entity kind, provenance, confidence, and explicit aliases.
2. Normalize only the comparison form. Preserve the original mention exactly for audit and rendering.
3. Resolve exact canonical names and explicitly curated aliases; report ambiguous collisions instead of silently choosing.
4. Use entity-kind constraints when the host knows whether it expects a person, location, asset, or organization.
5. Treat honorific removal only as an optional matching route; the honorific is not an entity identity.
6. Store address policies directionally by speaker and target, including preferred, allowed, forbidden, and unlisted terms.
7. Serialize and restore the identity and address registries without changing stable IDs.

**Required tests:** exact canonical match, explicit alias, ambiguity, expected kind, honorific handling, speaker-target isolation, forbidden address, and persistence.

**Acceptance:** `Mas Satria` may resolve to Satria when the alias/address policy allows it, but `Mas` must never create a brother relationship.

## v3.4.1 — Corrected Hermawan Speaker-Specific Family Addresses

**Goal:** Correct a narrow family-address canon without replacing the v3.4 identity system.

**Primary files:** `entityResolution.ts`, `socialRelations.ts`, and the existing entity/address regression tests.

**Agent steps:**

1. Patch only the explicitly affected directed relationships and address rules.
2. Preserve Dhanu-to-Hermawan: `Papah Hermawan` preferred; `Papah` allowed.
3. Add Nadia-to-Hermawan: `Papah`.
4. Add Mami Citra-to-Hermawan: `Papah`, while preserving that they are spouses. The address does not imply Citra is Hermawan's daughter.
5. Keep Satria-to-Hermawan: `Pak Hermawan` preferred; `Papah` variants forbidden.
6. Preserve Nadia/Citra/Hermawan/Dhanu family edges and spouse facts as separate relationship assertions.
7. Do not add a new generic global `Papah` alias.

**Required tests:** all speaker-target address paths, spouse-versus-parent distinction, and regression tests for Satria's professional address.

**Acceptance:** address behavior changes only for the defined speaker-target pairs; no global address rule is introduced.

## v3.5 — Contradiction Detection & Fact Reconciliation

**Goal:** Preserve competing claims and require explicit resolution rather than hiding or overwriting conflicts.

**Primary file:** `factReconciliation.ts`.

**Agent steps:**

1. Store each assertion with source provenance, subject, predicate, object, scope, confidence, status, and valid-time.
2. Use explicit predicate cardinality. Do not assume every relation is single-valued.
3. Detect conflicts only when scope, valid-time, and cardinality make them contradictory.
4. Keep objective world facts separate from beliefs, rumors, and plans.
5. Withhold unresolved contradictory claims from ordinary factual prompt context while reporting the conflict.
6. Support explicit claim selection and false-positive dismissal.
7. Preserve rejected, superseded, and disputed claims for audit and rollback.

**Required tests:** conflict detection, non-overlapping temporal claims, multi-valued predicates, scope separation, explicit selection, false-positive dismissal, query filtering, and persistence.

**Acceptance:** the engine never silently converts a conflict into a fact and never deletes the source evidence needed to inspect it.

## v3.6 — Advanced Retrieval & Learning-to-Rank

**Goal:** Add measurable ranking improvements after the permission-safe candidate retrieval stage.

**Primary files:** `learningToRank.ts`, `hybridRetrieval.ts`, `contextPlanner.ts`, `lorebookSearch.ts`.

**Agent steps:**

1. Inspect the existing BM25/BM25F and candidate pipeline. Keep the lexical baseline usable.
2. Combine independent retrieval streams with Reciprocal Rank Fusion rather than mixing incomparable raw scores.
3. Define one stable, normalized feature-vector schema and feature provenance.
4. Keep the default heuristic ranker available without labelled data.
5. Train LambdaMART only with human-labelled relevance examples. Split by query/campaign where appropriate to reduce leakage.
6. Never label unjudged candidates as irrelevant by default.
7. Capture permission-filtered candidate IDs and feature vectors for review without leaking private memory text.
8. Make the selected ranker explicit in diagnostics. Do not imply a trained model is active when the host has not supplied one.

**Required tests:** heuristic ranking, RRF, feature normalization, synthetic training/inference, model serialization/validation, labelled-data handling, and permission isolation.

**Acceptance:** ranking changes order among eligible results only. Neither a ranker nor an evaluation metric can grant access to a private memory.

## v3.7 — Roleplay Memory Intelligence Engine

**Goal:** Add source-preserving turn ingestion, memory candidates, review lifecycle, and incremental indexing.

**Read:** `MEMORY_ENGINE_DESIGN_V3.7.md` and `AGENT_INTEGRATION_V3.7.md`.

**Primary files:** `memoryIntelligence.ts`, `incrementalMemoryIndex.ts`, `roleplayMemoryEngine.ts`, `roleplayInput.ts`, `contextPlanner.ts`.

**Agent steps:**

1. Ingest each source message with a stable source ID and retain its exact original text.
2. Parse conservative action/dialogue/narration and awareness hints. Do not invent speaker, addressee, audience, recognition, or completion.
3. Keep scene presence, witnessed-by, told-to, and known-by as distinct fields.
4. Store extracted memories as candidates until the application's review/acceptance process approves them.
5. Keep importance, confidence, truth status, temporal validity, and access permission as independent concepts.
6. Group exact duplicates losslessly. Suggest near duplicates for review but do not delete or merge their source records.
7. Synchronize only changed source records into the existing lexical index.
8. Filter candidate/disputed/rejected/archived records and inaccessible memories before prompt assembly.

**Required tests:** exact text preservation, action/dialogue parsing, missing awareness metadata, candidate lifecycle, lossless grouping, near-duplicate review, incremental update/removal, strict access, and snapshot persistence.

**Acceptance:** source records remain recoverable in full and NPC context includes only accepted/eligible records that the NPC is explicitly permitted to know.

## v3.8 — Episodic Memory & Geographic Identity

**Read:** `AGENT_INTEGRATION_V3.8.md` and `MEMORY_ENGINE_DESIGN_V3.8.md`.

**Primary files:** `episodicMemory.ts`, `geographicIdentity.ts`, `countrySeedData.ts`, `episodicGeography.test.ts`, `roleplayMemoryEngine.ts`.

**Goal:** Separate stable place identity from individual event/visit identity and prevent country substitution.

**Agent steps:**

1. Store a canonical place ID independently from an episode ID.
2. Give every distinct visit/trip/celebration its own episode ID, fictional time, participants, event details, provenance, and review status.
3. Support parent/child geography only through registered location hierarchy.
4. Use exact canonical country IDs/codes and curated aliases. Sweden is `country:SE`; Switzerland is `country:CH`.
5. Do not let fuzzy lexical or semantic similarity override a country identity constraint.
6. Discover episode candidates conservatively. Do not invent attendance, dates, exact sequence, or participation.
7. Require explicit access grants for NPC episode recall.
8. Version persistence and provide migration/rollback for older snapshots.

**Required tests:** same place/different episodes, episode temporal separation, parent/child place rules, Sweden/Switzerland isolation, alias resolution, explicit participant/access gates, and persistence migration.

**Acceptance:** two visits to the same villa remain distinct events. A country or episode may not be substituted because its words look similar.

## v3.9 — Character Voice & Narrative Recall

**Read:** `AGENT_INTEGRATION_V3.9.md` and `MEMORY_ENGINE_DESIGN_V3.9.md`.

**Primary files:** `characterVoice.ts`, `narrativeCausality.ts`, `characterMind.ts`, `roleplayMemoryEngine.ts`, `narrativeVoice.test.ts`.

**Goal:** Preserve individual NPC voice/language constraints and retrieve reviewed causal context safely.

**Agent steps:**

1. Register speaker-specific language, register, pronoun, address, and language-competence profiles only from curated evidence.
2. For unconfigured NPCs, use a neutral fallback and do not invent a detailed voice profile.
3. Build a voice directive from the actual speaker and target relationship before generation.
4. Validate generated dialogue after generation and return violations with safe repair suggestions.
5. Store causality as explicit directed links between source-backed event IDs.
6. Distinguish candidate, reviewed, accepted, rejected, and rolled-back links where the schema defines those states.
7. Do not infer causes from chronological order alone.
8. Filter causal recall by the active character's knowledge and perspective.
9. Keep narrative recall separate from the underlying episode records.

**Required canon regressions:**

- Satria is Dhanu's friend, CLO, right hand, and Siska's older brother, not Dhanu's biological brother.
- Satria addresses Dhanu respectfully as a subordinate.
- Satria addresses Hermawan as `Pak Hermawan`, not `Papah`.
- Dhanu, Nadia, and Mami Citra may call Hermawan `Papah` under their specific family relationships.
- Pak Ujang speaks Indonesian and Sundanese, not fluent Javanese.

**Required tests:** per-speaker voice rules, address validation, language competence, multiple NPCs, unknown profile fallback, reviewed causal recall, rejected links, perspective isolation, and rollback.

**Acceptance:** generated dialogue respects the actual speaker-target context and causal retrieval never exposes a chain the character does not know.

## v4.0 — Indonesian Multilingual ColBERT Semantic Retrieval

**Read:** `AGENT_INTEGRATION_V4.0.md`, `ANDROID_ON_DEVICE_V4.0.md`, `MEMORY_ENGINE_DESIGN_V4.0.md`, and `MODEL_LICENSE_AND_ATTRIBUTION_V4.0.md`.

**Primary files:** `semanticRetrieval.ts`, `semanticFusion.ts`, `semanticModelConfig.ts`, `semanticEvaluation.ts`, `androidSemanticBridge.ts`, `android/JinaColbertOnnxRunner.kt`, `android/TokenizerContract.kt`, `scripts/download_jina_colbert_int8.py`.

**Goal:** Add an optional token-level late-interaction retrieval lane while retaining lexical search as a reliable fallback.

**Agent steps:**

1. Verify exact model source, revision, license, attribution, tokenizer files, special tokens, preprocessing, sequence limits, quantization, checksums, and runtime operator support from the exact artifacts.
2. Keep document-vector indexing and query inference contracts separate. Verify that both sides use identical tokenization and marker behavior.
3. Use ColBERT MaxSim or the explicitly implemented scoring contract; do not substitute a pooled-vector cosine score while calling it ColBERT.
4. Fuse lexical and semantic ranks using RRF. Do not compare unrelated raw score scales directly.
5. Apply identity, geography, episode, chronology, lifecycle, and knowledge permission gates before semantic scores can affect selection.
6. Keep model weights outside Git and verify downloaded artifacts with pinned revision and SHA-256.
7. Keep the Android path optional and CPU-first until the target device is benchmarked.
8. Fall back to lexical retrieval if model download, tokenization, initialization, inference, or semantic indexing fails.
9. Do not call an ONNX derivative official unless the model publisher explicitly provides that artifact.
10. Record real Android latency, peak memory, thermal behavior, battery impact, and retrieval quality before claiming device readiness.

**Required tests:** tokenizer parity, special-token handling, query/document contracts, MaxSim result behavior, RRF, missing/corrupt model fallback, hard permission gates, and persistence/index compatibility.

**Acceptance:** semantic retrieval may improve ordering only among already eligible memories. No model quality claim is valid without a reproducible test set and measurements.

## v4.1 — No documented repository milestone

There is no v4.1 heading in the current changelog and no dedicated v4.1 integration/design document in the tracked file list. The agent must not invent a v4.1 feature set, label unversioned code as v4.1, or fill the version gap by renaming unrelated work. Ask the repository owner for the intended v4.1 scope if it is explicitly requested.

## v4.2 — Scene-Relative Timeline, Retrieval Evaluation & Observability

**Read:** `docs/RELATIVE_STORY_TIME_V4.2.md`, `docs/RETRIEVAL_EVALUATION.md`, and the v4.2 notes in `AGENT_TASK.md`.

**Primary files:** `relativeStoryTime.ts`, `episodicMemory.ts`, `roleplayMemoryEngine.ts`, `retrievalEvaluation.ts`, `tests/relative-story-time.test.cjs`, `tests/retrieval-evaluation.test.cjs`.

**Goal:** Resolve relative story dates against the active fictional scene and measure retrieval quality from labelled examples.

**Agent steps:**

1. Require the host to pass the active fictional scene date/timestamp and IANA timezone.
2. Never use system time, `Date.now()`, message creation time, or database recorded time as fictional story time.
3. Resolve Indonesian/English relative date expressions using the active scene anchor; retain unresolved references when information is insufficient.
4. Use timezone-aware half-open local-day boundaries.
5. Support a bounded nearby-day retrieval window only when there is a valid active scene anchor.
6. Give explicit dates in the current query precedence over default nearby-day recall.
7. Merge timeline and lexical retrieval by stable episode ID, preserving episode provenance and access permissions.
8. Keep candidate events in candidate state. A date/place candidate is not proof of attendance or completion.
9. Evaluate ranking with human-labelled relevance using Precision@K, Recall@K, MRR, and nDCG@K. Keep synthetic and real-corpus reports separate.
10. Expose diagnostics for temporal references and retrieval streams without revealing inaccessible memory text.

**Required tests:** Indonesian/English relative dates, active-scene anchoring, month/year resolution, timezone boundary/DST cases where applicable, explicit-date precedence, nearby window, unresolved references, duplicate episode merge, knowledge isolation, and ranking metrics.

**Acceptance:** an event labelled `Sunday 12th` can be resolved as two days before an active scene on Tuesday 14 January 2025 only when the active scene month/year are known. A character still cannot recall the event without an explicit access grant.

## v4.3 — Lexical Precision + Repository Integrity

**Read:** `docs/LEXICAL_PRECISION_V4.3.md` and this section. Inspect current code before editing because the implementation may evolve after this document is written.

**Primary files:** `lang.ts`, `lorebookSearch.ts`, `tests/lexical-precision-v4.3.test.cjs`, `scripts/repository-audit.cjs`, `FILE_CATALOG.md`, `package.json`.

**Goal:** Improve recall for Indonesian-English code-switching and spelling mistakes, expose explainable lexical expansion, and prevent duplicate repository files/implementations.

**Agent steps:**

1. Reuse `lang.ts` for tokenization, folding, Indonesian/English morphology, slang, and synonyms. Do not add another tokenizer or synonym dictionary.
2. Preserve exact surface tokens and add morphological variants as lower-weight terms.
3. For Indonesian-dominant sentences containing English words, use the existing English light stemmer as an additional path; do not remove Indonesian stemming or the existing sentence-level language detector.
4. Reuse the existing trigram index to nominate fuzzy candidates. Confirm them with bounded edit distance; do not replace trigram candidate generation with a full-vocabulary all-pairs scan.
5. Keep fuzzy matching conservative. Do not let fuzzy name similarity resolve a canonical person, merge entities, create aliases, grant knowledge, or bypass the existing candidate filter.
6. Expose query-side lexical expansion diagnostics (surface/stem/slang/synonym/synonym-stem/fuzzy plus weights). Do not include private retrieved-memory bodies in those diagnostics.
7. Test mixed-language queries, Indonesian inflections, slang, misspellings, transpositions, ambiguous short names, and false-positive control.
8. Run the repository-wide duplicate audit, strict TypeScript check, build, and synthetic regression tests.
9. Update the single file catalog when any repository file is added, removed, renamed, or changes its responsibility.
10. Update the changelog and README only with behavior that is implemented and verified.

**Required tests:** English inflections inside Indonesian sentences, mixed-language retrieval, short-token typo recovery, adjacent transposition, no false entity identity creation, diagnostics trace accuracy, exact-duplicate file detection, and repeated substantial function body detection.

**Acceptance:** no byte-identical repository files or repeated substantial TypeScript/JavaScript function bodies are reported by the audit; all tests pass; exact source text and hard knowledge gates remain intact.

## v4.4 — Host Runtime Integration & Memory Lifecycle

**Read:** `docs/ROLEPLAY_RUNTIME_INTEGRATION_V4.4.md`, `docs/INTEGRATION_SPEC.md`, and the v3.7/v4.2 sections above.

**Primary files:** `roleplayMemoryEngine.ts`, `memoryIntelligence.ts`, `episodicMemory.ts`, `relativeStoryTime.ts`, host integration adapters, host chat request/stream lifecycle, and source-lifecycle regression tests.

**Goal:** Connect the existing source-preserving memory engine to real host chat turns and reversible message lifecycle events without adding a second memory engine or weakening epistemic boundaries.

**Agent steps:**

1. Reuse the existing `RoleplayMemoryEngine.ingest()` path. It already segments mixed action/dialogue/narration while retaining exact source text and stable segment IDs.
2. Require a stable host source ID for every user and assistant turn. Supply a source revision when available. Re-ingestion under the same source ID replaces its old derived segments and must be safe on retries.
3. Add/use `removeSource(sourceId)` for a message deletion or rewind. Remove its records and index postings in one source-level operation, detach only those memory links from episodes, and preserve unrelated sources/events.
4. Ingest assistant text only after a completed non-empty generation. Never persist partial streaming chunks as a final assistant turn.
5. Keep user/assistant turns in candidate review state unless an explicit host workflow accepts them. Do not promote generated dialogue to canon automatically.
6. Pass speaker, addressee, audience, witness, recognized-entity, scene, location, and access metadata only when explicitly resolved. Empty or missing values must remain unknown.
7. Pass `storyTimeAnchor` only from an authoritative fictional scene date/time. Never pass wall-clock, database, or message-recorded time as story time. If the host has no valid anchor, omit it.
8. If legacy and v4 retrieval run together, use shadow mode or v4 mode. Never inject both retrieved-memory blocks into one prompt. Preserve recent chat history as conversation context.
9. Persist after successful ingestion/removal and test restart/restore. Keep edit, retry, regenerate, delete, and rewind semantics explicit.
10. Preserve all host-specific adapter behavior and compare drifted vendor files before syncing. Do not overwrite app-specific search options or compatibility changes without a reviewed merge.

**Required tests:** stable-ID re-ingestion, source-scoped removal, repeated removal idempotency, preservation of unrelated source records, episode-link detachment without episode deletion, action/dialogue source preservation, candidate review defaults, assistant completion-only ingestion, scene-time anchoring/no-clock fallback, prompt single-source mode, snapshot persistence, and strict NPC knowledge isolation.

**Acceptance:** completed turns enter the memory ledger once; edits/retries replace the same source; rewinds remove only the selected source; no NPC gains knowledge from mere presence or mention; no fictional time is guessed from the real clock; and each prompt contains only one retrieved-memory block.

## v4.5 — Structured Memory Summaries & Reviewable Grouping

**Goal:** Make automatic narrative summaries useful as readable, auditable memory documents rather than unstructured paragraphs. Preserve the original source, provenance, evidence class, and review state.

**Canonical module:** `memorySummary.ts`.

**Required behavior:**
1. Normalize model-produced structured JSON into a bounded schema with titled sections for characters, relationships, events/actions, locations, objects, decisions/current state, promises, emotional dynamics, unresolved information, and other details.
2. Render a stable Markdown view with headings and nested bullets. Every item must retain source references, evidence class, and review status.
3. Default generated items to `candidate`; never promote model-written summaries to accepted canon automatically.
4. Keep separate review states separate. Do not merge candidate, accepted, disputed, rejected, or archived items into one undifferentiated claim.
5. Bound section/item counts and text lengths. Malformed JSON must degrade to a source-backed candidate note, not silently discard the summary.
6. Preserve legacy plain-text summaries by normalizing them into an `other` section.
7. Group source-backed records by both memory kind and review status. Grouping is presentation-only and must not erase records or provenance.
8. Never infer speakers, addressees, witnesses, audience, or character knowledge from a name mention or scene presence.
9. Do not treat chronological order as causality, plans as completed events, dialogue as objective canon, or similarity as identity.
10. Keep immutable lorebook source bytes unchanged; structured summaries are derived output stored separately or appended only through the host application's established derived-memory path.

**Host integration:**
- Request structured JSON from the existing summarization model route.
- Return both the normalized structured object and a backward-compatible Markdown `summary` string.
- Store the Markdown in the existing summary/lorebook path so old sessions and search integrations continue to work.
- Provide a collapsible readable summary panel in the chat UI, with headings and evidence metadata.
- Preserve existing manual summary, re-summary, edit, delete, and background auto-summary workflows.
- Keep source bubble IDs stable and use them as provenance references.

**Regression tests:**
- JSON normalization and bounded input handling.
- Fenced JSON and malformed-output fallback.
- Legacy plain-text compatibility.
- Markdown rendering includes status, evidence, and source references.
- Grouping separates review states.
- Existing engine tests and repository audit remain green.
- Host app TypeScript and production build pass.

**Acceptance criteria:** Auto-summary produces grouped, readable memory sections in the existing Lorebook flow; generated claims remain candidates; source provenance is visible; old summary text still loads; no source lorebook bytes are rewritten by the engine; and both repositories pass CI.

## Standard implementation sequence for every future version

1. Confirm the requested version and read its scope above.
2. Capture the current branch, HEAD commit, package version, file inventory, and test status.
3. Search for existing code and tests before designing a new module.
4. Write a concise implementation plan in the PR/commit description or upgrade document.
5. Make the smallest change that satisfies the milestone. Prefer extending a canonical module over creating a parallel one.
6. Add regression tests before or with the implementation.
7. Run duplicate audit, type-check, build, and all tests.
8. Check API exports, persistence compatibility, and migration/rollback behavior.
9. Update `CHANGELOG.md`, `README.md`, `FILE_CATALOG.md`, relevant design docs, and the matching agent instruction only where the implemented scope changes them.
10. Commit the complete versioned change with a descriptive message.
11. Inspect CI for the exact commit. Report pass/fail based on the actual run, not expectation.
12. Report changed/unchanged files, tests run, CI link, migration notes, limitations, and whether the original lorebook hash was actually verified.

## Version completion template

For every upgrade report, fill in these fields:

- **Target version:**
- **Starting commit:**
- **Final commit:**
- **Existing implementation reused:**
- **Files added:**
- **Files modified:**
- **Files intentionally left untouched:**
- **Duplicate audit result:**
- **Type-check/build/test result:**
- **CI run and status:**
- **Persistence/API migration:**
- **Lorebook source available:** yes/no
- **Lorebook before/after SHA-256:** exact hashes or `not verified`
- **Known limitations:**
- **Rollback procedure:**

Do not describe a planned item as completed. Do not describe synthetic tests as real-corpus validation. Do not describe engine-side support as host-app integration until the host application actually passes the relevant data and exercises the feature.


## v4.6 — Individual NPC Identity & Relationship Continuity

**Goal:** Ensure every NPC has a distinct, persistent behavioral identity and that relationships survive long gaps or sparse mentions, without hard-coding any campaign's cast into the engine.

**Canonical modules:** `npcProfile.ts` (new profile registry), existing `socialRelations.ts` (single relationship graph), existing `characterVoice.ts` (speech mechanics), and existing `characterMind.ts` (subjective mental state). Do not create parallel voice, mind, or relationship engines.

**Profile dimensions:** personality, traits, values, motivations, fears, habits, emotional triggers, decision style, social behavior, boundaries, contradictions/nuance, relationship context, aliases, role, provenance, confidence, and review status.

**Rules:**
1. Profiles use stable campaign-scoped character IDs, never display names alone.
2. Personality facts retain source references and confidence. Candidate/disputed/rejected/archived profiles are not authoritative generation instructions.
3. Stable tendencies guide behavior but do not force deterministic reactions. NPCs reason independently and may disagree.
4. Reuse the existing `SocialRelationshipGraph` as the sole relationship store. Register explicit directed edges for family, sibling, spouse, friend, colleague, reporting line, rivalry, mentorship, alliance, and campaign-specific relations. Never infer edges from proximity, surnames, titles, honorifics, or dialogue style.
5. Retrieve profile and relationship context only for explicitly requested character perspectives. Knowing a relationship does not grant knowledge of private events.
6. Do not seed Dhanu/Nadia or any other cast in the universal engine. Campaign canon belongs in host/session data.
7. Keep the lorebook immutable. Lorebook profile extraction must be reviewable and provenance-backed; never auto-accept guesses or merge similar names.
8. Reuse `characterVoice.ts` for pronouns/register/language and `characterMind.ts` for subjective beliefs/goals/emotions. The new profile registry stores stable identity, not per-scene mental state.
9. Migrate v3.7-v4.5 snapshots by adding empty profile and social stores without discarding older data.
10. Run duplicate audit, strict type-check, build, all tests, and host-app checks. Sync only canonical changed/new modules into the app vendor directory.

**Required tests:** profile dimensions, provenance and review gating, missing-profile no-invention, snapshot round-trip, v3.7-v4.5 migration, explicit relationship direction, no address-to-kinship inference, perspective-only rendering, and unchanged legacy voice/knowledge tests.

**Acceptance:** each speaker receives their own accepted personality profile and explicit relationship facts; minor NPC profiles remain retrievable by stable identity; unknown facts remain unknown; engine remains campaign-agnostic.


## v4.7 — World, Character & Knowledge Evolution

**Goal:** Make durable parts of the campaign world and its people evolve over fictional time, retaining historical state and evidence. Implement this by extending the existing canonical stores. Do not create parallel identity, geography, scene, mind, episodic, or relationship systems.

**Design specification:** [docs/WORLD_AND_NPC_EVOLUTION_V4.7.md](./docs/WORLD_AND_NPC_EVOLUTION_V4.7.md).

**Canonical modules:** existing `temporalWorldState.ts`, `npcProfile.ts`, `socialRelations.ts`, `knowledgeGraph.ts`, `incrementalMemoryIndex.ts`, and `roleplayMemoryEngine.ts`. Keep using `geographicIdentity.ts` for canonical locations, `narrativeContinuity.ts` for active scene movement/presence, `episodicMemory.ts` for distinct visits/events, and `characterMind.ts` for scene-level subjective mental state.

**Required behavior:**

1. Register a durable entity once with a stable campaign ID. Entity kinds include character, organization, project, place, scene, situation, asset, and event. Use aliases only when source-backed.
2. Reuse exact place IDs from the existing geographic registry. Do not create an alternate place identity or duplicate current-scene presence/travel state.
3. Represent changing properties as temporal facts with fictional `validFrom`, optional `validTo`, separate `recordedAt`, source, assertion, confidence, and review status.
4. Keep planned changes separate from current state. A factory's proposed structural phase is not true until a source-backed completion/activation is recorded. Elapsed time is not proof of progress.
5. Preserve history when a fact changes. Use explicit supersession or plan activation; don't overwrite old facts. A query at an earlier fictional time must return the state that was valid then.
6. Treat new entity/fact extraction as candidate unless the source is explicit user canon or a trusted reviewed import. Never let model speculation become accepted world truth by default.
7. Derive age from an exact DOB if present. Otherwise preserve an age anchor. Never infer an exact birthday from a numeric age. A birthday month/day may be used only when explicitly sourced.
8. Propose stable personality evolution only when a meaningful sustained change is supported by a linked experience. Temporary emotions/beliefs/goals remain in `characterMind.ts`.
9. Extend the existing directed `SocialRelationshipGraph` with time-valid starts/ends and history. Do not auto-create inverse relations or kinship from labels/honorifics.
10. Distinguish confirmed/witnessed knowledge, told/reported information, rumors, and character inferences. Reports require that the reporter already knows the item; inferences require already-known evidence; rumor never becomes objective canon.
11. Keep identity and permission scopes separate. Active speaker IDs may select stable profile context, but only explicit perspective IDs can select private knowledge. Pass the fictional story timestamp into knowledge retrieval so future grants cannot leak backwards.
12. Add world and knowledge blocks under the same context token budget. When context is too large, return a diagnostic warning instead of silently exceeding budget or weakening permissions.
13. Upgrade campaign snapshots to v5 and preserve v1-v4 compatibility. Host adapters must create backups before migration and preserve all existing memory records/semantic sidecars.
14. Extend host APIs and pass active world entity IDs plus the authoritative fictional clock. A feature is not host-integrated until the prompt path actually injects the new blocks and host build/type-check passes.
15. Keep the original lorebook immutable and campaign data out of the canonical engine repository.

**Required regression tests:**

- Entity review gating and mention/explicit-ID selection.
- Project phase supersession, historical as-of lookup, explicit plan activation, and rollback.
- Age calculation from DOB; uncertainty for incomplete age anchors.
- Personality evolution proposal exclusion, accepted effective intervals, and snapshot round-trip.
- Relationship start/end time, historical queries, and no automatic inverse edge.
- Witness/report/rumor/inference provenance and rejection of unsupported knowledge transfer.
- Future-grant exclusion at earlier story times.
- Campaign v4-to-v5 and legacy snapshot migrations.
- Context token budget and prompt injection with no ordinary memory hit.
- Existing knowledge-isolation, narrative-continuity, geography, episodic, voice, and source-lifecycle tests.
- App type-check, production build, real host endpoint wiring, and byte-parity of vendored canonical modules.

**Acceptance:** A host can keep an ongoing project, places, situations and characters in a time-scoped world model; changing state preserves prior truth; age progression uses fictional time and only supported birth information; NPC personalities and relationships evolve with provenance; each NPC only knows what they have grounds to know; old sessions migrate safely; both engine and app CI pass.

**Known limitations to report:** the engine does not autonomously decide that an event occurred or a project reached its next phase; the host agent must detect source-backed changes and call the APIs. No visual review panel is included. Unknown birthdays remain unknown. The engine repository change does not seed any live campaign session.



## v4.8 — World-State Environmental Grounding

**Goal:** Ground environmental narration in the exact active fictional place, time-valid activity, and accepted observation channel.

**Canonical module:** `environmentalGrounding.ts`, extending the existing `TemporalWorldStateEngine`. Do not add a separate environmental database or activity registry.

**Required behavior:** Activities are reviewable situation entities linked to exact accepted place IDs. Their status and observations are temporal facts. On-site perception does not imply phone audibility or visibility from another zone. Planned/candidate activities cannot become present-tense ambience.

**Host requirements:** Supply exact scene place/zone IDs through `activeWorldEntityIds` and use the existing world entity/activity/fact review APIs. The host must not infer a specific activity from a sound alone.

**Verification:** v4.8 location scoping, review-state, fictional-time, phone-audibility regressions, app host API forwarding, engine tests and app build.

**Design:** `V4.8_WORLD_STATE_GROUNDING.md`.

## v4.9 — Campaign Genre, Purpose & Presentation Recognition

**Goal:** Recognize the roleplay genre and purpose before generation and apply the correct presentation format, with reliable explicit switching between campaigns such as D&D tabletop RPG and modern CEO simulation.

**Canonical module:** `roleplayMode.ts`. Extend the existing `RoleplayMemoryEngine`; do not create a second session store or campaign memory engine.

**Required behavior:**

1. Separate genre from purpose. Support modern, fantasy, science-fiction, historical, mystery, horror, post-apocalyptic, superhero, slice-of-life, romance, and custom genres; support tabletop-RPG, simulation, investigation, interactive-fiction, and sandbox purposes.
2. Select a presentation profile independently from the genre. D&D tabletop, modern simulation, mystery investigation, and genre narrative profiles are initial contracts.
3. Switch an existing session only when the latest user turn explicitly requests a mode/roleplay/campaign change. A dragon, sword, office, CEO, spaceship, or other incidental word must not change the active mode.
4. Bootstrap an unset session only from an unmistakable user request or a clear roleplay signal in host campaign configuration.
5. Preserve campaign-provided formatting and canon. Never invent dice, outcomes, mechanics, resource changes, or player decisions.
6. Do not infer a D&D edition from the phrase "D&D". Retain a named edition/ruleset only when explicitly selected.
7. Persist one active mode per application session and replace the whole prompt contract on a mode switch so prior-format instructions do not leak.
8. Advance campaign snapshots from v5 to v6. Preserve v1-v5 migration and all existing campaign state. Do not auto-assign a genre to legacy saves.
9. Expose the mode API through the curated package entry point and integrate it into the host's actual /api/chat generation path, independently of shadow/v4 memory prompt mode.
10. Keep the mode block compact. It must not compete with the existing token-budgeted lorebook/memory system.

**Required regression tests:** explicit D&D detection, edition uncertainty, D&D-to-modern CEO switching, modern-to-D&D switching, incidental vocabulary stability, casual mention rejection, configuration bootstrap, snapshot v6 round-trip, and v5 migration without mode invention.

**Acceptance:** a user can start a D&D roleplay and receive tabletop presentation, then explicitly switch back to a modern CEO simulation and receive the modern presentation. Subsequent in-world messages retain the active mode. The mode state survives reloads and legacy campaigns migrate without data loss.

**Known limits:** v4.9 does not implement tabletop rules, dice adjudication, combat, character sheets, spell costs, or inventory transactions. Campaign memory is still session-scoped and not yet partitioned by mode; separate application sessions should be used for unrelated campaigns until memory partitioning is implemented.

**Design:** `V4.9_ROLEPLAY_MODE.md`.
