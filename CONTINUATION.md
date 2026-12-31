# Continuation Notes for Future Development Sessions

This file is the durable handoff for future ChatGPT sessions. Read it before making changes. Do not assume chat history is available or authoritative; the current repository state is the source of truth.

## Repository and working agreement

- Repository: https://github.com/dhanzwh/roleplay-memory-engine
- Default branch: `main`
- Canonical implementation: TypeScript source in the repository root.
- Package version at this handoff: `4.9.0`. Performance maintenance does not automatically justify a feature-version bump.
- User's direction: continue autonomously in small, reviewable commits; do not wait for repeated "continue" prompts; keep the repository maintained like a real open-source project.
- Keep the default engine lightweight and deterministic. Do not add large ML model weights, mandatory inference, heavyweight runtime dependencies, or speculative features just to make progress.
- Preserve existing roleplay behavior and all hard gates: source provenance, review status, NPC knowledge/perspective, identity, geography, chronology, episode eligibility, deterministic ordering, and token budgets.
- Never rewrite or commit the user's private lorebook, chat history, or campaign corpus.
- Do not claim measured latency, memory, battery, or thermal improvements without reproducible benchmark evidence and, for device claims, measurements on the target Android device.

## How to resume

1. Fetch the latest `main` commit and inspect the current GitHub Actions run. The handoff commit below is only a checkpoint, not a permanent branch pointer.
2. Read `ROADMAP.md`, `CHANGELOG.md`, `PERFORMANCE_NOTES.md`, and this file.
3. Inspect the relevant source and tests at the current `main` ref before editing. Do not blindly apply old patches or trust stale line numbers.
4. Make one focused implementation change at a time, add a regression test, update the changelog/performance notes/roadmap/file catalog when applicable, and verify CI.
5. If CI fails, inspect the exact failing test and logs, fix the cause, and rerun. Do not report a green pipeline until the latest relevant run is completed with `conclusion: success`.
6. Continue from the next roadmap priority when the current work is complete. Avoid repeating completed optimizations.

## Current development checkpoint (2026-12-31, persisted structured lorebook metadata)

- Latest engine implementation/test checkpoint: `28460a30e564e810ef9b1058d50ab1babb298a9d`; CI [52992906270](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52992906270) passed strict type-check, build, all Node regressions, and compiled TypeScript regression programs.
- Every immutable lorebook import now runs `structureLorebookEntry()` and stores a first-class `MemoryRecord.lorebookStructure` containing category, explicit date/time, explicit location, explicitly labelled participants, labelled fields, typed search tags, source length, and extraction-presence flags.
- Typed structure tags are indexed by the existing BM25F path. Nested structure is deeply detached in both `RoleplayMemoryEngine` and `IncrementalMemoryIndex` public reads and survives the existing JSON snapshot schema. No ranking weights or snapshot version changed.
- Tests cover event extraction, missing metadata, automatic tag indexing, first-class structure persistence, nested mutation isolation, and snapshot round-trip.
- RoleplAI has synced all 54 canonical TypeScript files at app source commit `2de4375ab6f77fe7caa83da8843c6bfbd47c8b02`; app CI [52993084978](https://github.com/dhanzwh/RoleplAI/actions/runs/52993084978) passed parity, type-check, deterministic tests, and app build. Android APK workflow [52993085017](https://github.com/dhanzwh/RoleplAI/actions/runs/52993085017) was still in progress at the last check.
- RoleplAI's host adapter now splits dated event headers into independent source chunks and exposes a read-only structure preview endpoint plus a Settings inspector. These app-only changes do not modify the canonical lorebook source.
- Next: finish verifying app CI/APK, then extend the management surface with entry filtering, review/edit controls over derived metadata, and safe reprocessing of legacy lorebooks. Preserve source immutability and do not change ranking weights until labelled retrieval evaluation supports it.

## Current development checkpoint (2026-12-31, structured lorebook ingestion)\n\n- Latest engine source/test checkpoint: `0c5b07501bbb48fd43872c23da361d5098d58b0f`; CI [52992419997](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52992419997) passed strict type-check, build, all Node regressions, and compiled TypeScript regression programs.\n- Added `lorebookStructure.ts`: deterministic extraction of category, explicit date/time, explicit location, explicitly labelled participants, and labelled key/value fields. Missing information stays missing; no dates, places, or witnesses are invented.\n- `RoleplayMemoryEngine.importLorebookChunks()` now runs the structure extractor on every imported chunk and adds typed `type:`, `date:`, `place:`, `character:`, and `field:` tags to the existing indexed memory record. Original source text remains unchanged; ranking weights and snapshot schema are unchanged.\n- Added `lorebookStructure.test.ts` and import-level regressions. This first milestone makes the metadata searchable through the existing index; it does not yet persist a separately editable structured object or perform model-based semantic extraction.\n- Downstream RoleplAI sync and UI preview are in progress. Next: finish dated-event chunk boundaries, surface structured entries for management/review, and add labelled retrieval tests before tuning ranking.\n- No private lorebook corpus, chat history, or user campaign data was committed.\n\n## Current development checkpoint (2026-12-30)

- Engine implementation and regression checkpoint: `9e450a8ac93a52e385e39ffec57b490987cc326d`; the latest documentation checkpoint is tracked by the current `main` branch.
- Engine CI [52758451828](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52758451828) completed successfully, including strict type-check, build, all Node regressions, and compiled TypeScript regression programs.
- Source lifecycle audit added a derived `sourceId → memory IDs` reverse index to `IncrementalMemoryIndex`. Source-scoped list/replacement/removal use the owning source bucket; source ownership changes and snapshot restoration rebuild the index consistently.
- Episodic lifecycle audit added a derived `memory ID → episode IDs` reverse index. Replacing/attaching/detaching event links updates the map; source deletion now visits only affected episodes. Shared links, unrelated episodes, and snapshot restoration are covered.
- Character profile prompt rendering now explicitly prioritizes the canonical personal name over role/title labels for ordinary references and familiar direct address, and discourages repetitive title-based vocatives. This is a prompt instruction, not a deterministic generation guarantee.
- The shared TypeScript regression covers Dan with the role "CEO and Founder", reverse episode links, and reverse-index restoration. A separate CJS regression covers source ownership moves and source-scoped deletion.
- RoleplAI source sync is complete at app code commit `6faa08a623e8ac6f2e021a88f8ed136d0e3d5cc4` (followed by sync-document updates); app CI [52758474991](https://github.com/dhanzwh/RoleplAI/actions/runs/52758474991) passed live upstream parity, type-check, deterministic Memory V4 tests, and app build. The Android APK workflow [52757662541](https://github.com/dhanzwh/RoleplAI/actions/runs/52757662541) was still running when this checkpoint was written.
- No package-version bump or snapshot-schema change. No private lorebook, campaign, or chat data was added.

## Current development checkpoint (2026-12-31, blended-family address semantics)

- Latest engine implementation/test checkpoint: `b87ba72e60afdf2937930826569e17cd62e87604`; CI [52944540386](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52944540386) passed type-check, build, all Node regression tests, and compiled TypeScript regression programs.
- The family relationship parser now recognizes explicit biological fathers as well as mothers. When a child is explicitly recorded as knowing a biological relationship, both child and named biological parent are included in that fact's knowledge boundary.
- Explicit marriage plus biological parentage can derive a non-biological stepmother/stepfather relationship. Co-residence remains a separate fact; no parentage is inferred from living together. Explicit affectionate address evidence such as `Bunda` is retained in the step-parent fact details.
- Prompt planning now tells a child to address a recorded biological mother as `Mama`/`Ibu` (or an explicitly established maternal form), never `Tante`/`Aunty`; a biological father receives paternal address guidance. A parent’s cousin is not promoted to the child’s aunt/uncle. Step-parent bonds remain meaningful without being mislabeled as biological parentage.
- Regression fixtures cover six separate children, Nadia's five biological children, Arkan's distinct biological parentage, Nadia's non-biological stepmother role and `Bunda` address, co-residence, and the child's/parent's knowledge boundaries. No private lorebook or roleplay transcript was committed.
- Engine CI [52944540386](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52944540386) passed the latest source/test batch.
- RoleplAI vendored source sync includes byte-identical current `contextPlanner.ts` and `entityCatalog.ts` at app commits `e51fdd8331011372301b926fa4cdc2a497f94715` and `a4bcf2975f31a20672656a998b34a7b7cfddecaf`; app CI [52944397383](https://github.com/dhanzwh/RoleplAI/actions/runs/52944397383) passed parity, type-check, deterministic tests, and app build. Android APK [52944397437](https://github.com/dhanzwh/RoleplAI/actions/runs/52944397437) passed and uploaded arm64 artifact ID `18320354219` (49,052,331 bytes).
- Next relationship-model priority: adoption and guardianship with explicit social/legal parent distinctions and knowledge boundaries. Retrieval ranking weights remain unchanged.

## Current development checkpoint (2026-12-31, family relationship semantics and retrieval evaluation)

- Latest engine implementation checkpoint: `7ba6388219f652a651b3a9301bfc6327f348ba5a`; CI [52943831148](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52943831148) passed type-check, build, all 77 Node tests, and 14 compiled TypeScript regression programs.
- `CharacterRelationshipFact` adds identity-linked relationships with biological-parentage, co-residence, optional per-NPC `knownByCharacterIds`, and explanatory details. `contextPlanner` renders these as explicit facts and distinguishes biological parents from courtesy-family labels and non-biological household caregivers.
- `buildLorebookCatalog()` now extracts unambiguous Indonesian/English biological-mother/child statements and mirrors the relationship across both character records. If the source explicitly says the child was told/understands, the child ID is retained in the knowledge boundary. This is intentionally conservative; it does not infer parentage from cousin links, shared homes, or vague prose.
- Labelled retrieval-quality tests now include paraphrase variants and strict knowledge boundaries; no production ranking weights were tuned.
- RoleplAI vendored source sync checkpoint: `acd02f31034347111f621acd0a1d4521c99069e5`; app CI [52943732608](https://github.com/dhanzwh/RoleplAI/actions/runs/52943732608) passed live upstream parity, type-check, Memory V4 tests, and app build. The most recent completed APK artifact is from the preceding source checkpoint and should not be presented as a build of this final prompt wording correction.
- No package-version or snapshot-schema bump. No private lorebook or roleplay transcript was committed.

## Current development checkpoint (2026-12-30, namespace and Indonesian addressing)

- Latest engine implementation and labelled retrieval regression checkpoint: `b9e8f3a85991140a446e1724b0addfa41852135a`.
- Engine CI [52760665634](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52760665634) completed successfully: type-check, build, Node regression suite, and compiled TypeScript regression programs all passed.
- `IncrementalMemoryIndex.listRecordsBySourcePrefix()` iterates source buckets and returns only records whose exact source IDs match a namespace prefix. `RoleplayMemoryEngine.importLorebookChunks()` now uses it instead of scanning every authoritative memory record. Regression coverage checks similarly named namespaces and unrelated source isolation.
- Host semantic-sidecar invalidation was audited: it already removes vectors using exact changed/removed record IDs and atomically persists the resulting sidecar; no broader scan was required.
- Character profiles and catalog `CharacterRecord` support optional `addressing` metadata, passed through to prompt rendering. Indonesian `Mas` and `Abang` are honorific/kinship address terms rather than given names; standalone honorifics are excluded from personal-name alias matching. The no-stacking rule activates from stored profile metadata or the current query/recent scene wording, so it does not depend on a manually populated address field. It explicitly forbids using both terms for the same person in one sentence. Speaker-specific conventions can distinguish family `Abang Dhanendra` from Javanese household staff `Mas Dhanendra`.
- Address instructions are injected when profile aliases, relationships, facts, description, or explicit addressing metadata contain `Mas` or `Abang`. Empty profile fields are omitted. This remains prompt guidance rather than a deterministic output postprocessor.
- Shared TypeScript and CJS regressions cover the Dan CEO role-only activation, Dhanendra's canonical name, standalone honorific alias exclusion, distinct family/Javanese forms, no-stacking directive, and namespace-prefix isolation. New labelled retrieval-quality cases cover Indonesian-English code-switching, family/company facts, strict NPC knowledge, repeated visits, and exact story-day windows; no ranking weights were tuned.
- RoleplAI source sync code checkpoint: `ceedec1b681468e9dd7dd338854e120ff525f1ee`; app CI [52760702919](https://github.com/dhanzwh/RoleplAI/actions/runs/52760702919) passed live parity, type-check, deterministic Memory V4 regressions, and app build; Android APK workflow [52760702824](https://github.com/dhanzwh/RoleplAI/actions/runs/52760702824) is still building the final scene-triggered address rule.
- No snapshot schema or package version change. No user lorebook, chat corpus, or model weights were committed.

## Last verified checkpoint

- Engine current handoff checkpoint: `c44ba97e6ef319cdd12b7dc8a164ad3ad572cfed` (2026-12-29); implementation/test checkpoint: `97b9478875a36fdf9f0ac8ec8d04c8cb5b9185cc`.
- Implementation CI [52454212894](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52454212894) and latest handoff CI [52455784198](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52455784198) completed successfully: type-check, build, 62 Node regression tests, and 14 deterministic TypeScript regression programs passed.
- Performance run [52454179359](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52454179359) completed successfully and uploaded the `roleplay-memory-performance-report` artifact. At 2,500 memories/250 episodes it measured strict episode retrieval at 0.152 ms median and strict context assembly at 3.084 ms median.
- Benchmark fixture defaults: Node.js 22 hosted runner; memory scales 250/1,000/2,500; 25/100/250 episodes; 32 accepted project entities; 320 accepted world facts; strict NPC perspective is Nadia; two warm-ups and nine measured calls for each of three queries.
- At 2,500 memories/250 episodes, separate hosted runs observed strict episode retrieval at 1.898 ms baseline, 1.327 ms after query preparation reuse, and 0.152 ms after per-record normalized-field caching. Strict context medians were 4.401, 3.393, and 3.084 ms. The final run also showed broad slowdown in unrelated catalog/hybrid workloads; repeat under comparable conditions and do not claim stable percentage or device-level gains.
- No snapshot schema or package version changed. No private lorebook, model weights, or user campaign data was added.

## Downstream host application synchronization

- Host app: https://github.com/dhanzwh/RoleplAI (default branch: `main`).
- Current app `main`: `21e6f8620b17882f5526b75d0e4629972e99b3e2` (2026-12-29); implementation sync checkpoint: `666a47b3f4eaa52927920918eea7ec346aeb648a`; later commits only update synchronization documentation.
- Canonical engine implementation checkpoint synchronized: `772fec2b361ad579168b7b2b451bd1fc766326dc`; current canonical engine `main`: `c44ba97e6ef319cdd12b7dc8a164ad3ad572cfed`.
- All 52 vendored implementation/test TypeScript files under `src/lib/memoryV4/` are byte-identical to canonical root-level engine files. The package root export barrel `index.ts` is intentionally excluded because the app imports implementation modules directly.
- Latest app CI [52455794555](https://github.com/dhanzwh/RoleplAI/actions/runs/52455794555) passed live upstream parity, type-check, all 17 Memory V4 test cases, and app build on the current app `main`.
- Android APK for the synchronized code checkpoint [52455325273](https://github.com/dhanzwh/RoleplAI/actions/runs/52455325273) completed successfully and uploaded artifact `RoleplAI-Android-arm64`, ID `18117236598` (49,047,465 bytes).
- The latest app head contains only synchronization-document updates after the successful code APK. Its redundant docs-only APK rebuild [52455794519](https://github.com/dhanzwh/RoleplAI/actions/runs/52455794519) was still in progress at the last check; it is not required to validate the already-built code checkpoint.
- The app exposes `npm run test:memory-v4`, which runs the vendored regression programs, host semantic-sidecar lifecycle tests, and `contextAssemblyRegression.test.ts`. The private real-corpus test remains excluded.
- The app also exposes `npm run benchmark:memory-v4` and a manual `memory-v4-performance.yml` workflow. Its CI parity check runs on pushes, PRs, weekly schedule, and manual dispatch.
- Host semantic sidecar invalidation commit: `cfcfee6fbe0f87401eb55ed0da2eb03a57671c09`. It invalidates vectors from exact changed record IDs and atomically persists/deletes the RPMI sidecar for source edits, lorebook refresh, batch ingestion, and source deletion.
- Context-allocation/query-reuse engine changes included in this sync: `roleplayMemoryEngine.ts` revision-scoped duplicate lookup cache, `episodicMemory.ts` bounded detached episode copies, once-per-search query normalization/token reuse, WeakMap normalized-field cache with same-ID replacement invalidation, `lorebookSearch.demo.ts` expanded benchmarks, and `contextAssemblyRegression.test.ts` shared regression.
- Engine benchmark [52454179359](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52454179359) measured 0.152 ms median strict episode retrieval and 3.084 ms strict context assembly at 2,500 memories/250 episodes. Separate hosted runs vary; do not claim a stable percentage improvement or Android device performance without repeated controlled runs/device measurements.
- No snapshot schema change, package version bump, private lorebook data, campaign snapshot, model weights, or chat-history export was added.

## Completed optimization work to preserve

### Hybrid retrieval and ranking
- `hybridRetrieval.ts`: query-level character/asset aliases, graph labels, and normalized query phrases are prepared once per query rather than once per fused candidate.
- Candidate text is normalized once and reused for entity, graph, and exact-query phrase evidence.
- BM25F precomputes per-document/per-field term frequencies and field lengths.
- Reciprocal Rank Fusion tracks the best rank by candidate ID rather than repeatedly enumerating rank objects.
- Ranking formula, feature definitions, weights, candidate eligibility, hard permission gates, and deterministic tie behavior were intended to remain unchanged.
- Regression file: `tests/hybrid-ranking-performance.test.cjs`.

### Geographic context synchronization
- `GeographicIdentityRegistry.forEachLocation()` iterates IDs without producing a full serialized registry snapshot or cloning every location.
- `TemporalWorldStateEngine.hasEntity()` checks membership without cloning the entity.
- `RoleplayMemoryEngine.syncWorldPlacesFromGeography()` obtains detached location details only for IDs not already present in world state.
- Existing host-owned world entities must not be overwritten.
- Regression file: `tests/geographic-sync-performance.test.cjs`.

### World evolution context
- `TemporalWorldStateEngine.renderEvolutionContext()` reuses one detached accepted-entity collection for alias matching, long-lived project/situation selection, and final entity selection.
- Eligible accepted active/planned facts are grouped by subject in one pass before rendering, instead of rescanning the complete fact list for every entity.
- Preserve fact order, accepted/review filtering, current-vs-planned rendering, time scoping, and candidate/dispute rules.
- Regression coverage is in `tests/v4.7-world-and-npc-evolution.test.cjs`.

## Known implementation boundaries

- `buildContext()` synchronizes geography/world state, resolves scene-relative time and geography, retrieves source memories and episodes, consolidates duplicates, applies review/knowledge gates, token-counts selected items, merges lexical/timeline event hits, and optionally traverses accepted causal memory.
- `EpisodicMemoryStore.search()` prepares normalized query evidence once per scan, retains internal records only while filtering/scoring/sorting/limiting, then clones only the bounded results. The returned records and nested arrays remain detached.
- `RoleplayMemoryEngine.getConsolidationContext()` caches exact-duplicate output plus member/cluster lookup maps against the source-ledger revision. The public `consolidate()` method returns detached copies; cache state is not serialized and is rebuilt from authoritative memory records after restore.
- The benchmark uses synthetic fixture data. Its search tests include a discriminative low-document-frequency term because automatic lexical stop-term filtering removes highly frequent terms. Context benchmarks set `session: false`.
- `package.json` runs the root TypeScript regression programs from `dist/`; CJS tests run from `tests/*.test.cjs`. The real-corpus test remains excluded from the default synthetic suite.
- Snapshot schema remains v6. Do not alter persisted schemas for performance-only work.




## Current development checkpoint (2026-12-31, adoption and guardianship semantics)

- Latest engine implementation checkpoint: `6334f53873535b4ac351e735b63f37c9c2d387ca`; latest engine CI [52946649394](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52946649394) passed strict type-check, build, Node regressions, and compiled TypeScript regression programs.
- `CharacterRelationshipFact` now has an optional typed `parentStatus` distinguishing `adoptive` from `legal-guardian`, while retaining the existing `biological` flag and snapshot compatibility. Explicit adoption creates mirrored adoptive-parent/adopted-child facts; explicit guardianship creates separate legal-guardian/ward facts. Neither relationship is inferred from co-residence, and guardianship never implies parentage.
- Adoption/guardianship extraction supports explicit Indonesian and English wording, retains explicit child-awareness boundaries, and does not overwrite separately recorded biological parents. Prompt rendering gives adoptive mothers/fathers appropriate maternal/paternal address guidance while refusing to invent parentage or parent titles for legal guardians.
- Shared-parent parsing now accepts natural wording such as a named parent having a child with another named parent and a child being described as a biological child of both. Regression coverage verifies Dhanu and Vanya remain distinct biological parents of Arkan, and the spouse-derived step-parent fact preserves Nadia's stepmother role.
- The blended-family regression preserves Arkan's biological mother Vanya, biological father Dhanu, Nadia's non-biological stepmother bond, her affectionate Bunda address, co-residence as a separate fact, and explicit child/NPC knowledge boundaries. No private lorebook or roleplay transcript was committed.
- Roadmap adoption/guardianship milestone is completed. Retrieval ranking weights remain unchanged; labelled retrieval-quality evaluation remains the next open evaluation priority.
- RoleplAI vendored source sync checkpoint: engine `6334f53873535b4ac351e735b63f37c9c2d387ca`, app code commit `e18045a75848312ef1f951a0b7f604945c4a04ec`; synchronized `entityCatalog.ts`, `contextPlanner.ts`, and `contextAssemblyRegression.test.ts`. RoleplAI CI [52946509882](https://github.com/dhanzwh/RoleplAI/actions/runs/52946509882) passed live upstream parity (52/52 TypeScript files), type-check, deterministic Memory V4 regressions, and production web build. The app synchronization documentation CI [52946534506](https://github.com/dhanzwh/RoleplAI/actions/runs/52946534506) also passed. Android arm64 APK workflow [52946509923](https://github.com/dhanzwh/RoleplAI/actions/runs/52946509923) is still building the synchronized code checkpoint.
- No package version bump or snapshot schema change. No large model weights, private lorebook, or campaign transcript were added.
