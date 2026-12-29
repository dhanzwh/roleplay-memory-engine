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

- Checkpoint commit: `1c47e13a031ad54252cc3c71a0584396f21e251a`
- Checkpoint date: 2026-12-29
- Latest Actions run at checkpoint: https://github.com/dhanzwh/roleplay-memory-engine/actions/runs/52446961520
- Result: CI completed successfully. Type-check, repository audit, build, and all 62 Node regression tests passed.
- The context-scale regression is independently verified at commit `9fd005f7a46354fd5791537927b7537c561a01be`; its Actions run passed with 62 tests and zero failures.
- A manual benchmark workflow now exists at `.github/workflows/performance.yml`. It has been added and CI is green, but no full benchmark timing report has yet been captured. Trigger it from the Actions page before citing baseline numbers.
- The current branch may have advanced since this note was written. Always refresh it first.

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

## Current roadmap and next work

The authoritative ordered backlog is in `ROADMAP.md`. At this checkpoint the next high-value task is:

1. Extend the existing `lorebookSearch.demo.ts` harness. It already generates a deterministic multi-megabyte lorebook, indexes thousands of scenes, measures snapshot creation/load and lexical search latency, and exercises the context planner. Do not create a duplicate benchmark harness.
2. Add a repeatable context-assembly benchmark for `RoleplayMemoryEngine.buildContext()` using synthetic, non-private campaign data at several scales. Include memories, episodes, geography, world facts, and optional knowledge restrictions where the public APIs allow.
3. Record corpus dimensions, Node version, warm-up count, measured iterations, median and p90/p95, and heap deltas only when GC is explicitly available. Keep timings informational, not CI pass/fail thresholds.
4. Before optimizing `buildContext()`, inspect costs such as `consolidate()`, memory retrieval, token counting, episode merging/sorting, geography resolution, and world evolution rendering. Only change a hotspot after the harness makes its cost reproducible.
5. In every optimization, preserve token budget behavior and all permission/review/chronology/geography gates. Add focused tests before considering the item complete.

After context assembly, audit source replacement/removal and derived-index invalidation. Reverse indexes or caches must be justified by mutation and snapshot-round-trip tests; never introduce stale-cache risks.

## Known implementation boundaries

- `buildContext()` currently calls geographic-to-world synchronization, resolves scene-relative time and geography, retrieves source memories, calls `consolidate()`, deduplicates exact duplicate groups, token-counts selected memory and episode items, merges lexical/timeline episode hits, and optionally traverses causal memory.
- `lorebookSearch.demo.ts` already has a large-corpus benchmark section, a separate context-planner workload, and a new multi-scale `RoleplayMemoryEngine.buildContext()` workload. Extend it with context-engine coverage rather than duplicating its generated-corpus machinery.
- The lexical index's automatic stop-term filter removes terms that occur in a large fraction of the corpus. Synthetic retrieval benchmarks must include a discriminative low-document-frequency query term, otherwise a benchmark can accidentally report zero candidates. Standalone context benchmarks should set `session: false` so previous session-memory state does not contaminate measurements.
- `package.json` currently uses `npm test` for repository audit, TypeScript build, and Node's `tests/*.test.cjs` suite. The demo harness is invoked separately with `npx tsx lorebookSearch.demo.ts`; the manually triggered `.github/workflows/performance.yml` runs it on GitHub-hosted Node 22 without adding timing gates to normal CI.
- Snapshot schema is currently v6 for the v4.9 roleplay-mode feature. Do not bump or alter persisted schemas for performance-only work.

## Repository hygiene checklist

- Update `CHANGELOG.md` under Unreleased for user-visible or meaningful engineering changes.
- Update `PERFORMANCE_NOTES.md` with what work is avoided, what behavior is preserved, and what has not been measured.
- Update `ROADMAP.md` only when a task is genuinely completed or priorities change.
- Update `FILE_CATALOG.md` whenever adding, removing, or materially changing tracked files.
- Keep README links and current development/version descriptions accurate.
- Prefer focused conventional commit messages. Several commits are welcome, but avoid noisy one-line commits that do not represent a coherent change.
- Check the latest GitHub Actions run after pushing.
