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

## Last verified checkpoint

- Engine code and test checkpoint: `09e7d791c8f092b51d99ffd6e0bf11c16010fe32` (2026-12-29).
- CI run [52453176640](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52453176640) completed successfully: type-check, build, 62 Node regression tests, and 14 deterministic TypeScript regression programs passed.
- Performance run [52453176621](https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52453176621) completed successfully and uploaded the `roleplay-memory-performance-report` artifact. It includes isolated strict memory and episode retrieval timings.
- Benchmark fixture defaults: Node.js 22 hosted runner; memory scales 250/1,000/2,500; 25/100/250 episodes; 32 accepted project entities; 320 accepted world facts; strict NPC perspective is Nadia; two warm-ups and nine measured calls for each of three queries.
- At 2,500 memories, one before/after pair observed strict episode retrieval at 1.898 → 1.327 ms median and strict context assembly at 4.401 → 3.393 ms median after query preparation reuse. A later run showed broad runner slowdown across unrelated workloads. Treat the result as promising but not stable; no device-level gain is claimed.
- No snapshot schema or package version changed. No private lorebook, model weights, or user campaign data was added.

## Downstream host application synchronization

- Host app: https://github.com/dhanzwh/RoleplAI (default branch: `main`).
- RoleplAI vendors the engine under `src/lib/memoryV4/`; `src/lib/memoryV4Integration.ts` and the Express routes are host-owned and must not be overwritten during canonical source syncs.
- Current app checkpoint: `ca5f5c92259061b1f1818b43bd817e35e49e7b45` (2026-12-29).
- Canonical source revision synchronized: `20b103c47161bab5bf1a3c07e8adb3921cd3e6cb`.
- All 51 vendored implementation TypeScript files were byte-identical to canonical files. The engine package's `index.ts` export barrel is intentionally not vendored because the app imports explicit implementation modules.
- App CI checks canonical upstream parity on every push and pull request, on a weekly schedule, and through manual dispatch. It fetches `roleplay-memory-engine/main` as a second checkout and fails on any missing, extra, or changed implementation module.
- The app exposes `npm run test:memory-v4` for 13 deterministic vendored test programs plus host integration coverage. The private real-corpus test is intentionally excluded.
- The app also exposes `npm run benchmark:memory-v4` and a manual `memory-v4-performance.yml` workflow. Benchmark output remains informational and is not a CI timing gate.
- Host adapter sidecar fix commit: `cfcfee6fbe0f87401eb55ed0da2eb03a57671c09`. It invalidates vectors from the engine's exact changed-record diagnostics and atomically persists/deletes the RPMI sidecar for source edits, lorebook refresh, batch ingestion, and source deletion.
- App CI run `52449105892` on commit `e1985af3bdbe1d8be3dce86a98181d85e2eb534f` passed upstream parity, type-check, all 16 regression cases, and application build.
- Android APK run `52448713956` completed successfully for the adapter code change and uploaded the `RoleplAI-Android-arm64` artifact (49,047,216 bytes).
- App CI run `52449355902` on the current app checkpoint passed source parity, type-check, all 16 tests, and the application build. Android workflow `52449355858` for the docs-only latest app head was still running at the last check; the adapter-code APK build `52448713956` already completed successfully.
- No benchmark timings have been captured. Do not claim a measured latency, battery, or thermal improvement from this source sync alone.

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


