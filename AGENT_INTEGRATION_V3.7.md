# v3.7 Agent Integration Contract — Roleplay Memory Intelligence Engine

This document is written for the coding agent that will connect the v3.7 modules to the host roleplay application. Treat it as an implementation contract. Do not infer missing application data, and do not modify the original lorebook.

## 1. What v3.7 is

v3.7 adds a deterministic memory-intelligence layer built from ordinary TypeScript data structures, regular expressions, bounded token-set comparison, the existing lexical search engine, and explicit application metadata. It does not require a large language model, embedding API, vector database, GPU, or network service.

The engine adds five capabilities:

1. **Structured memory intake:** separates `*actions*`, quoted dialogue, and narration while preserving the exact original message and source offsets.
2. **Awareness signals:** tracks supplied speaker, addressee, audience, scene, location, time, and explicit identity mentions. It reports missing attribution rather than guessing.
3. **Memory prioritization:** assigns an explainable importance score using memory type, correction cues, source category, entity links, scene/time metadata, recurrence, confidence, and review status.
4. **Lossless consolidation:** exact duplicates can share one display representative while every source record remains stored. Similar wording is only a review suggestion and is never automatically merged.
5. **Incremental indexing:** only changed/new/deleted memory records are applied to the existing `LorebookSearch` index. The whole lorebook does not need to be retokenized after every chat turn.

## 2. Preserve the data boundaries

- Keep the original lorebook byte-for-byte unchanged and treat it as read-only source material.
- Treat memory records, fingerprints, duplicate clusters, and search postings as derived application data. Store them separately from the lorebook.
- Keep `sourceText` and `text` exactly as received. The engine normalizes text only for comparison fingerprints; it never overwrites the stored wording.
- Keep importance, confidence, review status, and character access separate. A high importance score does not prove truth or authorize access.
- Keep plans separate from completed events. The local `mau/akan/will/going to` cue classifier only emits a `plan` memory candidate. The host must explicitly confirm completion before changing `TemporalWorldStateEngine` or `NarrativeContinuityEngine`.
- Keep identity mention separate from recognition. A name found in text does not mean an NPC knows that person.
- Keep scene presence separate from dialogue audience. A present character is not automatically a witness or a recipient.
- Never use `includeCandidates`, `includeDisputed`, or `includeArchived` in ordinary character prompt construction unless the application deliberately wants a labeled review/debug view.

## 3. Recommended architecture: share the current search index

The easiest integration is to wrap the same `LorebookSearch` instance that is already used by `planContext()`. This lets the old lorebook and newly approved conversational memories participate in the existing retrieval, BM25F/RRF/LambdaMART, and context-budget pipeline.

```ts
const loreSearch = new LorebookSearch(); // Creates the application's existing local lorebook search index.
loreSearch.addMany(lorebookChunks); // Loads the already split read-only lorebook chunks once; do not rewrite the source file.
const incrementalIndex = new IncrementalMemoryIndex(loreSearch); // Wraps the same search engine so memory changes are incremental.
const memoryEngine = new RoleplayMemoryEngine({ index: incrementalIndex }); // Creates the memory engine without creating a duplicate search corpus.
```

If the app already has a populated `LorebookSearch`, pass that instance to `IncrementalMemoryIndex` instead of creating another one. Do not call `importLorebookChunks()` for the same lorebook sections if those sections are already indexed in the shared engine, or the prompt may contain duplicated lore records.

A separate `RoleplayMemoryEngine()` is also supported. In that design, call `buildContext()` and account for its token cost separately. Do not append its output without budgeting it alongside `planContext()`.

## 4. Ingest each roleplay message

Call `ingest()` once for each stable source message. Reuse the same `id` when the host edits or reprocesses that message. Pass a stable `createdAt` or leave it omitted; the engine retains the original timestamp when re-ingesting an existing source without a new timestamp.

```ts
const ingestResult = memoryEngine.ingest({ // Creates source-backed memory candidates and updates only this message's derived index records.
  id: message.id, // Supplies the host application's stable message ID; do not generate a new ID on every app render.
  sourceType: message.role === 'user' ? 'user-turn' : 'assistant-turn', // Identifies the source category without assuming assistant-generated statements are true.
  text: message.text, // Passes the original message exactly as stored by the host application.
  speakerId: resolvedSpeakerId, // Supplies a speaker only when the app has resolved the actual in-character speaker.
  presentCharacterIds: scene.presentCharacterIds, // Supplies current scene presence for awareness only; it does not grant knowledge.
  addresseeIds: resolvedAddresseeIds, // Supplies targets only when the dialogue parser or app has resolved who was addressed.
  entityIds: resolvedMentionEntityIds, // Supplies canonical entities linked to this memory by the app's trusted resolver.
  recognizedEntityIds: knownRecognizedEntityIds, // Supplies only identities the active character is explicitly known to recognize.
  entityRegistry, // Allows exact canonical-name and explicitly registered alias detection without inventing aliases.
  sceneId: scene.id, // Supplies the stable current scene ID when available.
  locationId: scene.locationId, // Supplies a canonical location ID when available, not a guessed location name.
  storyTime: scene.storyTime, // Supplies fictional-world time separately from wall-clock message creation time.
  sourceRevision: message.revision, // Supplies a stable host revision so the app can audit which source version was indexed.
  access: { // Starts an explicit access envelope; fill each field only from the app's actual knowledge/event records.
    visibility: 'private', // Uses private unless the application can prove the content is globally public.
    knownBy: [resolvedSpeakerId], // Grants the speaker access only when that character is explicitly known to know their own message/event.
    witnessedBy: actualWitnessIds, // Lists only characters confirmed to have directly witnessed the event or heard the line.
    toldTo: actualRecipientIds, // Lists only characters confirmed to have been explicitly told the information.
    eventId: event.id // Links access to a reversible story event when the host has one.
  }, // Ends the exact per-character access envelope.
  reviewStatus: 'candidate' // Keeps new chat/assistant content unreviewed until the application decides how to accept it.
}); // Finishes ingestion and receives records, awareness warnings, and index-change diagnostics.
```

Important integration notes:

- If the actual speaker is unknown, omit `speakerId`; do not infer it from the most recently active NPC.
- If the dialogue target is unknown, omit `addresseeIds`; a mentioned character is not automatically the addressee.
- `presentCharacterIds` only records scene presence. It must not be copied into `witnessedBy` or `toldTo` without an actual observation/hearing decision.
- `knownBy` is an access grant. It is not the same as the utterance's audience. `witnessedBy` and `toldTo` should be populated from the host's actual event/utterance result.
- A user action such as `*aku sarapan dan minum kopi.*` is parsed as an action segment. If the host records it as a completed player action, it can explicitly approve that record after updating the world/scene state.
- Dialogue such as `"Bunda, Abang Dhanendra mau ikut..."` may be locally classified as a plan candidate because it contains `mau`. That is not proof that anyone left, arrived, or even agreed to go.
- The parser never mutates the original message and never decides which NPC heard a line.

## 5. Approve memories deliberately

Chat and assistant records default to `candidate`. The host application or a trusted review path must decide when a memory becomes accepted.

```ts
memoryEngine.setReviewStatus(ingestResult.records[0].id, 'accepted'); // Approves one record only after the app confirms its narrative/event status.
```

Do not approve every assistant reply wholesale. An NPC can be mistaken, lie, speculate, or express a belief. Use the existing v3.3 character-mind and v3.5 fact-reconciliation engines to preserve subjective beliefs and conflicting assertions separately. A memory should be accepted as world canon only after the host's explicit validation policy says it is safe.

`setReviewStatus()` updates the search-index metadata immediately. The shared `contextPlanner.ts` also has a hard v3.7 lifecycle gate: chunks whose kind starts with `memory:` are eligible for normal prompt retrieval only when their encoded review status is `accepted`. This gate applies before retrieval ranking and pseudo-relevance feedback.

## 6. Awareness: what the engine can and cannot infer

Use `analyzeTurn()` when the app wants an awareness frame without storing a durable memory.

```ts
const awareness = memoryEngine.analyzeTurn({ // Parses one current turn and reports only grounded scene/attribution signals.
  text: latestUserMessage, // Supplies the exact original message.
  activeSpeakerIds: [activeCharacterId], // Supplies the speaker the application has selected for this turn.
  presentCharacterIds: scene.presentCharacterIds, // Supplies presence without granting dialogue knowledge.
  recognizedEntityIds: characterKnownEntityIds, // Supplies the active character's known identities from the knowledge/recognition system.
  addresseeIds: resolvedAddresseeIds, // Supplies only explicitly resolved dialogue targets.
  audienceIds: actualAudienceIds, // Supplies only characters confirmed to have received the statement.
  currentSceneId: scene.id, // Supplies the current scene ID when known.
  currentLocationId: scene.locationId, // Supplies the current canonical location ID when known.
  storyTime: scene.storyTime, // Supplies the fictional timeline timestamp when known.
  entityRegistry // Supplies curated canonical names and aliases for exact mention detection.
}); // Returns parsed segments, entity mentions, warning messages, and explicit attribution status.
```

`mentionedEntities` reports exact registered canonical names/aliases found in the text. It can report `resolved`, `ambiguous`, or `unresolved`. It does **not** add an entity to `recognizedEntityIds`, does not assign a speaker, and does not grant knowledge. For example, an explicit alias `Mas Satria` may resolve to Satria, but the word `Papah` is not a global alias unless the identity registry explicitly and correctly registers it (speaker-scoped terms belong in `SpeakerAddressBook`, not global identity aliases).

## 7. Importance and consolidation

`scoreMemoryImportance()` uses visible rules rather than model-generated judgments. It gives higher starting priority to canon, corrections, profiles, relationships, preferences, and durable state than to ordinary dialogue. It applies small lifts for explicitly linked entities, scene/location metadata, recurrence, and concrete dates/quantities. It applies separate confidence and review-status factors.

This is a priority heuristic, not a truth detector. High importance does not turn a candidate into accepted canon.

`consolidate()` behaves conservatively:

- Exact normalized duplicates are grouped only when kind, review state, time interval, scene, location, speaker, entity IDs, and access envelope match.
- Exact clusters preserve every original `MemoryRecord` and every source reference. Only prompt/display repetition is reduced.
- Similar-but-not-identical text appears in `potentialDuplicates` as a review suggestion. It is never auto-merged, summarized, or used to resolve contradictory facts.
- The review scan has a maximum comparison budget. Increase `maxComparisons` only after profiling the real campaign memory size.

The engine does not generate lossy summaries. Prompt rendering adds metadata labels around the exact stored memory text.

## 8. Search and prompt construction

For a separate memory index or an audit tool, use `search()`:

```ts
const hits = memoryEngine.search(query, { // Retrieves memories with the same local lexical engine and deterministic importance rerank.
  perspectiveCharacterIds: [activeNpcId], // Requires the NPC's explicit identity for strict knowledge authorization.
  strictKnowledge: true, // Fails closed when the perspective list is missing or an access grant is unknown.
  knowledgeGraph, // Uses the existing per-character graph as the authoritative access decision when supplied.
  includeCandidates: false, // Keeps unreviewed chat/assistant candidates out of ordinary prompt retrieval.
  includeDisputed: false, // Keeps unresolved claims out of ordinary prompt retrieval.
  importanceWeight: 0.22, // Blends normalized lexical score with deterministic importance while keeping lexical relevance dominant.
  activeEntityIds: activeEntityIds // Applies a small importance lift to memories linked to entities in the current turn.
}); // Returns only records that pass lifecycle, privacy, and host candidate filters.
```

For a standalone memory block, use `buildContext()` with the target model's tokenizer and a hard token budget. It returns `memoryBlock`, `items`, `tokensUsed`, and `warnings`.

For the recommended shared-index design, keep using `planContext(loreSearch, input)` as the single prompt-budget owner. The v3.7 accepted-memory lifecycle check is built into `contextPlanner.ts`; strict per-character knowledge permissions still run through the existing knowledge graph or explicit chunk metadata. Do not append `buildContext()` a second time when the same records are already in the shared `LorebookSearch`, or the same content will be duplicated and budgeted twice.

```ts
const plan = planContext(loreSearch, { // Uses the shared lorebook-plus-memory index and the existing context budget planner.
  maxContextTokens: modelContextLimit, // Supplies the roleplay model's context window.
  maxOutputTokens: reservedOutputTokens, // Reserves room for the next model response.
  loreShare: lorebookShare, // Preserves the application's existing lore/history budget slider.
  query: latestUserMessage, // Passes the exact user turn unchanged.
  messages: recentMessages, // Supplies recent history oldest-to-newest without the latest query duplicated.
  perspectiveCharacterId: activeNpcId, // Selects the NPC whose knowledge is being assembled.
  knowledgeIsolation: 'strict', // Enables the hard fail-closed knowledge permission gate.
  knowledgeGraph, // Supplies explicit witness/telling/public grants.
  rankerMode: 'heuristic' // Uses the v3.6 small deterministic reranker unless a genuinely trained model is available.
}); // Returns the budgeted plan with accepted and accessible memories only.
```

Send the model `plan.history`, `plan.loreText`, and other intended plan outputs. In strict NPC mode, never replace filtered `plan.history` with the raw application transcript.

## 9. Incremental source updates

- Call `ingest()` again with the same message/section ID when that source is edited. Stale segment IDs from the old revision are removed and changed segments are indexed.
- Call `replaceSource(input)` as a readable alias for replacing one source message or section.
- Call `importLorebookChunks(namespace, chunks, revision)` only when importing/updating a complete pre-split lorebook namespace. It uses one bulk index sync and removes old sections missing from the new snapshot.
- Call `remove(id)` only when the host intentionally deletes a memory record.
- Do not call full lorebook indexing on every roleplay turn. Per-turn intake should update only that message's records.
- FNV-1a fingerprints are non-cryptographic change detectors. They are not security hashes or evidence of file integrity. Use a cryptographic hash outside this module if the application needs tamper detection.

## 10. Persistence

The memory ledger is authoritative. The search index is derived and can be rebuilt.

```ts
const save = memoryEngine.toJSON(); // Captures all source-backed records, lifecycle states, provenance, and the derived-index manifest.
const serialized = JSON.stringify(save); // Stores the snapshot in the campaign database or app save slot, not in the lorebook.
const restored = RoleplayMemoryEngine.fromJSON(JSON.parse(serialized)); // Rebuilds the local postings and verifies the saved manifest against the source records.
```

For faster restarts, the lower-level `IncrementalMemoryIndex.snapshot()` returns the existing search engine's binary snapshot plus the source fingerprint manifest. `IncrementalMemoryIndex.fromSnapshot(snapshot, records)` verifies that the supplied authoritative records match the saved manifest before restoring postings. If verification fails, rebuild from trusted records instead of using stale postings.

## 11. Existing engines remain authoritative for their own domains

- Use `NarrativeContinuityEngine` and `TemporalWorldStateEngine` for current scene and world-state mutations. Memory awareness only emits signals.
- Use `RoleplayKnowledgeGraph` to record exact witnesses, utterance recipients, observations, and revocable grants. Do not derive grants from scene presence.
- Use `CharacterMindEngine` for character-specific memories, beliefs, suspicions, emotions, goals, and intentions. Do not store one character's belief as global truth.
- Use `SpeakerAddressBook` for speaker-target-specific forms of address. Do not convert `Mas`, `Papah`, `Pak`, or similar words into global entity aliases or kinship edges.
- Use `FactReconciliationEngine` for disputed claims and explicit adjudication. Do not choose a conflicting fact merely because it is newer or scores higher.
- Use the v3.6 retrieval/ranker for ranking permitted candidates. Ranking never overrides access, review, or contradiction gates.

## 12. Integration verification checklist

- [ ] The original lorebook file is still byte-for-byte unchanged.
- [ ] The same stable message ID is used on edits/re-ingestion.
- [ ] The exact original message is stored in `sourceText` and passed unchanged to the roleplay model.
- [ ] `speakerId` is provided only after actual speaker resolution.
- [ ] `addresseeIds` are provided only after target resolution.
- [ ] `presentCharacterIds` never become `witnessedBy`, `toldTo`, or `knownBy` automatically.
- [ ] `recognizedEntityIds` come from the active character's knowledge/recognition data, not text mentions.
- [ ] Ambiguous aliases remain ambiguous until the app resolves them.
- [ ] New chat/assistant records remain candidates until an explicit approval workflow accepts them.
- [ ] Strict NPC search supplies every speaker ID required for a shared multi-NPC response.
- [ ] Strict memory access uses the existing knowledge graph or explicit per-character grants and fails closed when those are missing.
- [ ] `planContext()` is used with the same `LorebookSearch` instance when using the shared-index design.
- [ ] The host supplies its actual model tokenizer for reliable token budgeting.
- [ ] The app does not append `buildContext()` a second time when shared-index memories are already in `planContext()`.
- [ ] Exact duplicate groups retain all source records; near duplicates are never auto-merged.
- [ ] Only changed source records are reindexed on ordinary chat turns.
- [ ] Campaign snapshots are saved outside the original lorebook and verified during restore.

## 13. Current implementation limits

- Memory classification is intentionally conservative and based on local bilingual lexical cues plus explicit metadata. It is not a full natural-language understanding model.
- Entity mentions are found only through exact canonical names and explicitly registered aliases. There is no fuzzy identity guessing in this module.
- Near-duplicate detection uses token-set similarity and produces review suggestions, not semantic equivalence decisions.
- Memory importance is a deterministic baseline, not a trained ranking model. It can later be combined with v3.6 LambdaMART when the app has human-reviewed labels.
- The original full roleplay lorebook is not included in this package, so the host app must rerun the read-only real-corpus test against its own source file after integration.
