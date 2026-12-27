# Roleplay Memory Engine

A modular retrieval, memory, and continuity engine for long-running AI roleplay.

**Repository status:** integration scaffold / specification handoff. The implementation modules from earlier development iterations have not yet been committed here. Do not assume that a feature is implemented merely because it is described in this repository.

## Non-negotiable project rule

The user's original lorebook is immutable source material.

- Never edit, normalize, rewrite, clean, reformat, split, or replace the original lorebook.
- Treat it as read-only input.
- Put indexes, metadata, embeddings, databases, caches, migrations, and derived memory artifacts in separate files or storage.
- If the lorebook is available during integration, calculate and record its SHA-256 before and after every test or migration that could touch it.
- A matching hash is required to claim it remained unchanged.

## Start here

1. Read [AGENT_TASK.md](./AGENT_TASK.md) completely.
2. Read [docs/INTEGRATION_SPEC.md](./docs/INTEGRATION_SPEC.md).
3. Inspect the host roleplay application's actual source tree and the actual engine files supplied by the user.
4. Report what exists, what is missing, and what can be integrated safely before making broad changes.
5. Implement in small, reviewable stages. Preserve a working BM25/BM25F path while semantic retrieval is being validated.

## Project goals

- Retrieve relevant lore and episodic memories from a large Indonesian/English roleplay corpus.
- Preserve exact entity identity, location identity, chronology, event provenance, and character-specific knowledge boundaries.
- Keep each character's voice, language competence, relationships, and register consistent.
- Support Android on-device semantic reranking as an optional retrieval path, with a deterministic lexical fallback.
- Persist memory and world state safely across save/load and schema migrations.
- Make retrieval decisions observable and testable rather than hiding them in prompt text.

## Planned retrieval architecture

The intended direction is a hybrid pipeline:

1. Parse the user's turn into narration/actions, dialogue, and explicit facts.
2. Apply hard eligibility filters for identity, geography, chronology, episode, and character knowledge.
3. Retrieve lexical candidates using BM25/BM25F.
4. Optionally retrieve/rerank candidates with a multilingual ColBERT-style model.
5. Fuse rankings, for example with Reciprocal Rank Fusion (RRF).
6. Apply relevance, provenance, and contradiction checks.
7. Build a bounded, source-aware context for the roleplay model.
8. Validate generated character voice and continuity without rewriting the user's original input.

Semantic retrieval must never override hard identity or knowledge constraints.

## Important boundaries

- The repository is private at the time this scaffold was created.
- No model weights are stored in this repository.
- Do not commit the original lorebook, private roleplay content, credentials, tokens, or personal data.
- Do not add a repository license without the owner's explicit decision.
- Verify model provenance, exact revision, tokenizer contract, checksum, and license from primary sources before shipping a downloader or model integration.
- A model's multilingual benchmark score is not proof of quality on this user's lorebook. Evaluate against a labelled, privacy-safe test set.

## Status

See [docs/INTEGRATION_SPEC.md](./docs/INTEGRATION_SPEC.md) for the detailed requirements, acceptance criteria, and known verification gaps.
