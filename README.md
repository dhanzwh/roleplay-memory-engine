# Roleplay Memory Engine

[![CI](https://github.com/dhanzwh/roleplay-memory-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/dhanzwh/roleplay-memory-engine/actions/workflows/ci.yml)

A modular, source-preserving memory and retrieval engine for long-running AI roleplay. It is designed to keep events, people, places, chronology, character knowledge, and narrative continuity distinct instead of flattening a campaign into one vague summary.

**Development channel: Alpha (pre-release)**  
**Primary language: TypeScript**  
**Runtime target: Node.js 20+ for the test/build toolchain; engine modules are designed for embedding in a host roleplay application.**

## Current alpha highlights

- Recognizes explicit roleplay genre and purpose requests and selects a matching presentation contract, including D&D tabletop RPG and modern CEO simulation.
- Keeps the active mode per session, ignores incidental in-world words, and supports explicit switching between formats.
- Persists the mode in snapshot schema v6 while migrating v1-v5 saves without inventing a genre.

See [Campaign Genre, Purpose & Presentation Recognition](./V4.9_ROLEPLAY_MODE.md).

### Performance maintenance

- Hybrid reranking prepares query-level entity/graph evidence once per search and normalizes each candidate once.
- BM25F precomputes per-field term frequencies to avoid repeatedly scanning token arrays during scoring.
- The existing large-corpus demo supports configurable memory scales and query sets, strict NPC-permission context with episodes, isolated memory/episode retrieval, structured BM25F, and hybrid retrieval/reranking. Its GitHub Actions [performance workflow](https://github.com/dhanzwh/roleplay-memory-engine/actions/workflows/performance.yml) runs on relevant source pushes or manual dispatch and uploads a benchmark report.
- These are implementation optimizations, not a new persisted schema or numbered feature release. See [performance notes](./PERFORMANCE_NOTES.md) for scope and verification boundaries.

## What it does

- Retrieves source-backed memories with a deterministic lexical index and optional semantic retrieval.
- Supports optional on-device EmbeddingGemma 2 dense recall and Qwen3 cross-encoder reranking through a native Android bridge; BM25F remains the no-model fallback.
- Keeps repeated visits to the same place as separate episodic events.
- Tracks fictional valid-time separately from database recording time.
- Resolves relative dates against the active roleplay scene, not the computer clock.
- Enforces explicit per-character knowledge and witness boundaries before prompt assembly.
- Preserves geography, identity, provenance, review state, and character-specific voice constraints.
- Tracks durable world evolution through the existing temporal state engine, keeping project phases, place conditions, plans, and historical facts separate.
- Evolves NPC personality and explicit relationships over fictional time while preserving source provenance.
- Distinguishes what each NPC witnessed, was told, heard as rumor, or inferred.
- Exposes retrieval diagnostics and ranking metrics so failures can be measured instead of guessed.

## World-state grounding highlights

- Environmental activities are source-backed, time-valid, review-gated, and scoped to exact scene locations.
- Operational parent locations and child-zone construction remain independent; specific ambience requires an accepted activity and registered effect.
- Phone-call audibility is separate from on-site perception, and unsupported machinery/sounds are not invented as canon.

See [World State Grounding & Scene Causality](./V4.8_WORLD_STATE_GROUNDING.md).

## World and NPC evolution highlights

- Durable world entities and time-bounded facts let projects, organizations, places, assets, situations, and characters evolve while preserving prior state.
- Project phases and other future changes remain explicitly planned until a source-backed completion/transition is recorded.
- Character ages derive from exact dates of birth or sufficiently detailed age anchors; unknown birthdays are never invented.
- NPC personality changes and relationship transitions are time-aware, source-backed, and review-gated.
- NPC knowledge distinguishes witnessed, told/reported, rumor, and inference, with story-time permissions and separate identity vs. knowledge perspectives.
- Existing geography, narrative continuity, episodic memory, character mind, and social graph modules remain canonical; no duplicate place, scene, or relationship system is introduced.

See [World, Character & Knowledge Evolution](./docs/WORLD_AND_NPC_EVOLUTION_V4.7.md).

## NPC identity and relationship highlights

- Individual NPC profiles cover personality, traits, values, motivations, fears, habits, emotional triggers, decision style, social behavior, boundaries, and nuance.
- The existing explicit social relationship graph is integrated into perspective-scoped context. No campaign cast is hard-coded into the universal engine.
- Candidate profiles remain out of generation context until accepted; missing profiles do not invite invented character traits.

## Structured memory summaries

- Structured memory summaries with category grouping, readable Markdown rendering, source references, evidence labels, and explicit review states.
- Legacy plain-text summary compatibility and bounded malformed-output fallback.
- Presentation grouping never merges or deletes source records.

## Host runtime lifecycle

### Host runtime lifecycle

The engine now exposes source-scoped removal for message edits, deletion, and rewind. Stable source IDs allow the existing ingestion path to replace a message's derived segments on retry without accumulating duplicate memories. Assistant output should be ingested only after a completed response, and conversational records remain candidates until explicitly reviewed.

Host integrations must pass only authoritative fictional scene-time anchors and must not inject legacy and v4 retrieved-memory blocks together. Use shadow mode for comparison or v4 mode for the single prompt source.

See [Runtime Integration Guide](./docs/ROLEPLAY_RUNTIME_INTEGRATION_V4.4.md).

## Language and retrieval precision

### Indonesian-English code-switching and typo precision

The shared language analyzer now adds lightweight English morphology for eligible English words inside Indonesian-dominant sentences. The lexical search also uses bounded edit distance after trigram candidate generation, allowing conservative recovery of short spelling mistakes and adjacent transpositions. Exact token forms remain indexed, and typo variants receive a lower weight.

Search diagnostics expose `lexicalExpansions` so the host can inspect which exact, stem, slang, synonym, and fuzzy terms were actually admitted to a query. Fuzzy matching never creates entity identities or grants character knowledge.

See [Lexical Precision Guide](./docs/LEXICAL_PRECISION_V4.3.md).

### Repository integrity and file documentation

`FILE_CATALOG.md` describes the responsibility of every repository file, including source modules, tests, integration documents, Android support files, scripts, and configuration. `npm run audit:repo` checks for byte-identical files and repeated substantial TypeScript/JavaScript function bodies; `npm test` runs this audit before the build and synthetic tests.

See [Repository File Catalog](./FILE_CATALOG.md).

## Scene-relative timeline and retrieval evaluation

### Scene-relative timeline

The host supplies the active scene date/time. The engine resolves:

| Expression | Date relative to the active scene |
|---|---:|
| yesterday / kemarin | -1 day |
| day before yesterday / kemarin lusa | -2 days |
| today / hari ini | 0 days |
| tomorrow / besok | +1 day |
| day after tomorrow / lusa | +2 days |
| next day after tomorrow | +3 days |

If the active scene is Tuesday 14 January 2025, an event labelled Sunday 12th is resolved as 12 January 2025 and annotated as the day before yesterday.

The engine also searches a bounded nearby-day window by default, so a relevant recent event can enter an NPC's context even when the latest user message does not repeat its date. Strict character-knowledge filtering still applies.

See [Relative Story Time Guide](./docs/RELATIVE_STORY_TIME_V4.2.md).

### Retrieval evaluation

The new evaluation module computes Precision@K, Recall@K, MRR, nDCG@K, first relevant rank, missed relevant IDs, and unexpected top results. Runtime diagnostics expose lexical and timeline candidate counts and the exact date windows searched.

See [Retrieval Evaluation Guide](./docs/RETRIEVAL_EVALUATION.md).

## Architecture

~~~text
Roleplay turn + active scene clock
              |
              v
  turn awareness / source memories
              |
              v
  scene-relative time resolution
              |
              v
  hard eligibility gates
  identity / geography / knowledge /
  review state / episode / story time
              |
       +------+------+
       |             |
       v             v
  lexical search   timeline search
       |             |
       +------+------+
              |
              v
     merge by episode ID
              |
              v
  context budget + prompt directive
              |
              v
       roleplay model
              |
              v
  voice / continuity validation
~~~

The original lorebook remains a read-only source. Indexes, event records, derived metadata, caches, and evaluation outputs belong in separate storage.

## Quick start

Requirements: Node.js 20+ and npm.

    npm install
    npm run check
    npm test

- npm run check performs strict TypeScript checking.
- npm test builds the TypeScript modules and runs deterministic Node regression tests.
- Build output is written to dist/ and is ignored by Git.

## Host integration: active scene clock

Pass the fictional date for the scene currently being generated:

~~~ts
const context = engine.buildContext(latestRoleplayTurn, {
  storyTimeAnchor: {
    date: '2025-01-14',
    timeZone: 'Asia/Jakarta',
    sceneId: activeScene.id,
  },
  perspectiveCharacterIds: ['nadia'],
  strictKnowledge: true,
});
~~~

The host must supply an authoritative scene date or fictional timestamp. Never substitute message createdAt, database recordedAt, or the machine's current date.

For events, prefer numeric fictional timestamps in startTime/endTime. A human-readable timeLabel such as "Sunday 12th" is supported as a compatibility path when the active scene provides the month and year.

## Repository map

| Path | Purpose |
|---|---|
| relativeStoryTime.ts | Relative date parsing, timezone-aware day ranges, prompt directive |
| episodicMemory.ts | Distinct events, provenance, access grants, temporal event filtering |
| roleplayMemoryEngine.ts | App-facing memory and context orchestration |
| temporalWorldState.ts | Valid-time, recorded-time, plans, historical facts, rollback |
| narrativeContinuity.ts | Scene state, actions, presence, intentions, rewind/replay |
| characterVoice.ts | Character-specific voice and language constraints |
| narrativeCausality.ts | Reviewed causal links and perspective-safe recall |
| retrievalEvaluation.ts | Offline ranking metrics for labelled test sets |
| tests/ | Synthetic regression tests |
| FILE_CATALOG.md | Individual descriptions for every repository file |
| docs/ | Architecture, integration contracts, and upgrade notes |

## Project status and verification boundaries

This repository contains implementation modules and integration specifications. The engine is not yet integrated into the user's host roleplay application because that application's source and runtime pipeline are not part of this repository.

The repository's synthetic regression suite and strict TypeScript build are exercised by GitHub Actions on pushes and pull requests. CI does not include the user's original lorebook, private roleplay corpus, Android device, or on-device model benchmark; those verification boundaries must remain explicit.

The optional ColBERT semantic retrieval lane remains separate from the default engine. Model-weight execution, Android/Kotlin build integration, tokenizer parity, and device performance must be verified separately before claiming production readiness.

## Non-negotiable source rule

The user's original lorebook is immutable source material.

- Never edit, normalize, rewrite, clean, reformat, split, or replace it.
- Never run formatters or migrations against the original lorebook.
- Keep indexes, metadata, embeddings, databases, caches, and derived memory artifacts separate.
- Do not commit the original lorebook, private chat exports, credentials, or personal data.
- When the original source is available during a test, compare SHA-256 before and after any operation that could touch it.

## Documentation

- [Agent integration task](./AGENT_TASK.md)
- [Agent upgrade playbook](./AGENT_UPGRADE_GUIDE.md)
- [Engineering roadmap](./ROADMAP.md)
- [Continuation notes for future sessions](./CONTINUATION.md)
- [Integration specification](./docs/INTEGRATION_SPEC.md)
- [Architecture](./docs/ARCHITECTURE.md)
- [Relative story time v4.2](./docs/RELATIVE_STORY_TIME_V4.2.md)
- [Retrieval evaluation v4.2](./docs/RETRIEVAL_EVALUATION.md)
- [Lexical precision v4.3](./docs/LEXICAL_PRECISION_V4.3.md)
- [Performance notes](./PERFORMANCE_NOTES.md)
- [Repository file catalog](./FILE_CATALOG.md)
- [Changelog](./CHANGELOG.md)
- [Contributing](./CONTRIBUTING.md)
- [Security and private data](./SECURITY.md)

## License

No license has been added. All rights remain with the repository owner unless a license is explicitly chosen and committed.
