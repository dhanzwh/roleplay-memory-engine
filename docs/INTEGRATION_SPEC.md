

## 13. v4.2 scene-relative timeline and retrieval evaluation

The implementation in relativeStoryTime.ts resolves English and Indonesian relative-day expressions against the active fictional scene date. It does not use the computer clock.

The host request must pass storyTimeAnchor with either:
- date: ISO YYYY-MM-DD; or
- storyTime: Unix milliseconds plus an IANA timeZone.

The engine supports yesterday/kemarin (-1), day before yesterday/kemarin lusa (-2), today/hari ini (0), tomorrow/besok (+1), day after tomorrow/lusa (+2), and next day after tomorrow (+3), plus common numeric variants.

When the current query contains an explicit relative or calendar date, episodic retrieval searches that date window. Otherwise, a bounded nearby window (-2 through +3 days by default) makes recent and imminent episodes available for relevant recall. Episode labels such as "Sunday 12th" can be resolved against the active scene's month/year when no numeric story timestamp exists.

The timeline lane does not bypass:
- episode review lifecycle;
- canonical geography filters;
- explicit per-character knownBy/witnessedBy/toldTo access;
- the shared context token budget.

The engine returns a timeline directive and retrievalDiagnostics with lexical/timeline candidate counts and the exact date windows searched.

The retrievalEvaluation.ts module computes Precision@K, Recall@K, MRR, and nDCG@K from human-labelled query cases. It must not generate its own ground-truth labels. Synthetic CI fixtures are not a substitute for real-corpus evaluation.

See docs/RELATIVE_STORY_TIME_V4.2.md and docs/RETRIEVAL_EVALUATION.md for the host contract and limitations.


## 14. v4.4 host runtime lifecycle

The host must assign a stable source ID to each user and assistant turn and pass exact source text to the existing `RoleplayMemoryEngine.ingest()` API. Re-ingesting the same ID replaces the old source segments, so retries and edits do not accumulate duplicates. `RoleplayMemoryEngine.removeSource(sourceId)` removes all segments for one source in a single index batch and detaches only those memory links from episodes. It does not delete unrelated sources or episode identities.

Assistant turns should be ingested only after generation completes with non-empty output. New conversational memories remain candidates unless an explicit review workflow accepts them. Speaker, addressee, audience, witness, recognized-entity, and access metadata must remain absent unless the host has explicit evidence.

Pass `storyTimeAnchor` only from an authoritative fictional scene date/time. Never substitute system time, message creation time, or storage timestamps. If no valid scene date is available, omit the anchor and leave relative time unresolved.

When a legacy retriever and the v4 engine coexist, the host must select either shadow mode (run v4 but inject legacy memory only) or v4 mode (inject v4 and suppress legacy retrieved/pinned memory). Never inject both memory blocks. Keep recent conversation history as conversation context.

See `docs/ROLEPLAY_RUNTIME_INTEGRATION_V4.4.md` for the full lifecycle and acceptance contract.


## 15. v4.9 campaign genre, purpose, and presentation mode

Call `RoleplayMemoryEngine.resolveRoleplayMode({ text, campaignContext, recordedAt })` for each new user turn before prompt generation. The engine retains the current profile unless the latest user turn explicitly asks to start, switch, return to, or change the roleplay/campaign mode. Incidental setting vocabulary must not change it.

The profile separates `genre`, `purpose`, and `formatId`. D&D tabletop requests select a GM-oriented tabletop format without guessing an edition. A request to return to a modern CEO/business simulation replaces the tabletop contract with modern prose and operational-continuity guidance. The complete active mode block must be injected into the generation prompt even when memory-v4 retrieval is in shadow mode.

A host may set or clear the mode explicitly using `setRoleplayMode()` / `clearRoleplayMode()`. The app should expose the persisted mode through its session API so UI controls can inspect and change it.

Snapshot schema v6 persists one active mode per app session. v1-v5 snapshots remain valid and migrate with no inferred genre. The mode profile is configuration metadata, not fictional story time. Until campaign-memory partitioning is implemented, unrelated long-running campaigns should use separate app sessions.

The mode system selects presentation only. It does not roll dice, adjudicate D&D rules, update character resources, or invent outcomes. Those mechanics belong to later milestones.
