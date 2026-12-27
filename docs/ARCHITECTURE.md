# Architecture

## Runtime layers

1. Source layer: original lorebook and original roleplay messages. These remain immutable inputs.
2. Derived memory layer: segmented source records, event episodes, entity/place registries, temporal facts, and causal links. Each derived item keeps provenance.
3. Retrieval layer: lexical BM25/BM25F search, optional semantic retrieval, relative-time episode search, ranking fusion, and hard eligibility filters.
4. Context layer: source-aware rendering, token budgeting, scene timeline directive, and retrieval diagnostics.
5. Generation validation layer: character voice, geography, knowledge, and narrative-continuity checks.

## Request flow

The host application identifies the active scene and current speaker before calling the engine. It passes the current scene's fictional date and timezone through storyTimeAnchor.

The engine resolves relative dates before event retrieval. If the current turn explicitly asks about a date, the date window is authoritative. Otherwise, a bounded nearby-day window is used to make recent episodes available for relevant recall.

Episode eligibility is decided before ranking:

- event review state must be allowed;
- geography must match any exact query location/country filters;
- all requested NPC perspectives must have explicit event access in strict mode;
- event story time must overlap a resolved date window when temporal filtering is active.

The same event ID returned by lexical and timeline retrieval is merged once. Separate event IDs at the same venue remain separate.

## Trust boundaries

- A character appearing in the current scene does not automatically know every stored event.
- Participants, witnesses, recipients, and knownBy grants are explicit data, not inferred from proximity.
- A plan is not a completed event.
- Chronological order is not causation.
- A human-readable date label is weaker than an authoritative numeric story timestamp.
- The computer clock is never a fallback for fictional scene time.
- Candidate and disputed memories remain gated by review state.
- The source lorebook is never mutated by indexing, retrieval, or tests.

## Persistence

Campaign snapshots persist authoritative memories, episodes, geography, causal links, and voice profiles. Search indexes and semantic vectors are derived artifacts and should be rebuildable or versioned separately.

v4.2 adds request-time timeline resolution and evaluation utilities. It does not require a campaign snapshot schema migration because the active scene anchor and resolved day windows are request context, not persistent campaign state.
