# v4.4 — Host Runtime Integration & Memory Lifecycle

## Purpose

v4.4 closes the gap between the engine's source-preserving memory APIs and a host application's actual chat lifecycle. It does not add another retriever, tokenizer, identity resolver, or persistence database.

## Source-message lifecycle

- The host supplies a stable source ID for each user and assistant message.
- The host passes exact message text and a source revision. The engine's existing `ingest()` operation replaces derived segments belonging to the same source ID, making retries and edits idempotent.
- `removeSource(sourceId)` removes every segment for exactly one source in a single index batch and detaches those segments from episodes without deleting unrelated events.
- User and assistant turns default to candidate review state. They do not become accepted canon merely because the model generated or the user typed them.
- The host stores wall-clock recording time separately from fictional story time.

## Attribution and knowledge boundaries

The host must pass speaker, addressee, audience, witnesses, recognized entities, scene ID, location ID, and access grants only when those facts are explicitly known. Missing attribution remains missing. Presence in a scene does not prove that a character heard dialogue or witnessed an action. A name mention does not prove identity recognition.

Mixed roleplay text must retain the exact original message and segment offsets. Explicit action markup and quoted dialogue may be parsed for retrieval, but the original message sent to the roleplay model is never rewritten.

## Scene-relative timeline

The host passes `storyTimeAnchor` only when an authoritative fictional scene date or timestamp is available. Do not use the host computer clock, message creation time, or database recording time as fictional time. If the date is unknown, omit the anchor and allow relative phrases to remain unresolved.

When an explicit scene header is available, pass an ISO date and IANA timezone. A configurable host timezone may be used for local fictional dates without an explicit offset; the default should be documented by the host.

## Single prompt source and migration

A host that runs both a legacy memory path and the v4 engine must not inject both retrieved memory blocks into the same prompt. Use one of these modes:

1. **Shadow mode:** execute v4 retrieval and collect diagnostics, but inject only the legacy memory block.
2. **V4 mode:** inject the v4 memory block and suppress legacy retrieved/pinned memory injection for that request.

Recent chat history is conversation context, not a second retrieved-memory block, and may remain in the model's message list. Keep a reversible fallback until parity is demonstrated on a human-labelled corpus.

## Persistence and rewind

Persist the engine snapshot after successful ingestion and source removal. A host must call source removal or re-ingest the same source ID when a message is edited, deleted, regenerated, or rewound. Re-ingestion replaces the old source segments; removal detaches old source links. Episode deletion/revision remains a separate explicit lifecycle action.

## Acceptance criteria

- Re-ingesting one source ID replaces its segments without duplicates.
- Removing one source ID removes only its segments and updates the index once.
- Unrelated sources and episode identities survive source removal.
- Assistant output is ingested only after a completed non-empty response.
- The host supplies only an explicit fictional scene-time anchor.
- Exactly one retrieved-memory prompt source is injected per request.
- Strict knowledge and review-state filters remain active before prompt assembly.
- Snapshot persistence and restore preserve the source ledger.
- The original lorebook remains byte-for-byte read-only; verify its hash only when the actual source is available.

## Host rollout checklist

1. Backfill existing messages with stable IDs in deterministic conversation order.
2. Ingest the current user turn before retrieval so it can participate in same-turn parsing where appropriate.
3. Ingest the completed assistant response after generation, not partial streaming chunks.
4. Use a stable assistant source ID derived from the triggering user message or the host's persisted assistant message ID.
5. Keep dialogue/action attribution empty unless the host can prove it.
6. Run shadow mode and compare retrieval diagnostics.
7. Switch to V4 prompt mode only after acceptance tests pass.
8. Wire edit/delete/rewind events to `removeSource` or same-ID re-ingestion.
