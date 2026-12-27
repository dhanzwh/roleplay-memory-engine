# Character knowledge isolation: runtime contract

## The rule

The global lorebook is world canon. It is not automatically shared knowledge for every NPC.

For a character `C`, a private event or fact may enter `C`'s prompt only when at least one of these explicit conditions is true:

- `C` directly witnessed the event/fact.
- Another character who knows it explicitly told `C`.
- `C` actually read/heard the information from a recorded source.
- The event/fact is explicitly marked public.
- The application intentionally grants knowledge through a manual/story-state operation.

Being named in a memory, being an event participant, being related to someone, or being in the same broad location does not grant knowledge automatically.

## Separate event-level from fact-level knowledge

Use one event for the overall moment, and separate fact IDs for sensitive details:

```ts
const event = graph.registerEvent({
  id: 'event:family-boardroom-042',
  title: 'Family boardroom meeting',
  summary: 'A private family meeting took place.',
  participantIds: ['character:nadia', 'character:rania'],
  witnessedBy: ['character:nadia', 'character:rania'],
  facts: [{
    id: 'fact:boardroom-secret-042',
    subjectId: 'character:nadia',
    predicate: 'CONFIDENTIAL_DISCLOSURE',
    objectLabel: 'Confidential acquisition details',
    text: 'Nadia disclosed the confidential acquisition details.',
    confidence: 1,
    visibility: 'private',
  }],
});

// Nadia and Rania know the meeting happened, but not necessarily the fact.
graph.recordWitness(event.id, 'character:nadia', ['fact:boardroom-secret-042']);

// The detailed memory requires the fact-level grant.
const detailedMemory = {
  id: 'memory:boardroom-secret-042',
  text: 'Nadia disclosed the confidential acquisition details.',
  knowledge: { eventId: event.id, factIds: ['fact:boardroom-secret-042'] },
};
```

The above example intentionally distinguishes event knowledge from its private contents. Even a broad `witnessedBy` grant cannot bypass a chunk's `factIds` list.

## Information transmission

`recordTelling(from, to, eventId, factIds)` verifies that the source already knows the event and every fact being told. If not, it throws rather than quietly creating impossible knowledge.

Use a separate event for a private aside if only two characters hear it. Do not add all scene participants as witnesses to every private line. For a spoken line, `recordUtterance({ speakerId, heardBy, text, ... })` is the app-facing helper. `heardBy` must contain only actual listeners, not everyone located in the room. Use `recordObservation()` for nonverbal facts perceived by one character.

## Conversation history is also protected

A strict memory gate alone is insufficient if an NPC still receives an unfiltered transcript. In strict POV mode:

- Whole messages require `ChatMessage.knowledge` metadata.
- Mixed-audience assistant responses must use `ChatMessage.segments`, with independent provenance for each segment.
- Public messages are visible to all; unclassified messages are blocked.
- The returned `plan.history` is a safe, POV-filtered view. Keep the original transcript in the app's canonical storage and never send it through another unfiltered prompt path.
- The latest user message (`query`) is always visible as direct model input. Record it as an utterance only when it is in-character speech that the NPC actually heard, not when it is OOC instruction.

For a message with public narration plus a private aside, split it into segments. If only some segments are visible, only their text is returned; the parent message ID is not treated as fully represented for source-summary deduplication. Segment IDs can be used as individual `Chunk.source` values.

## Asset knowledge levels

An NPC can know:

1. An object exists and what model/type it is (`grantAssetKnowledge`).
2. Who owns/operates it (`grantAssetOwnershipKnowledge`).
3. Where it is assigned/located (`grantAssetLocationKnowledge`).

These are distinct grants. `visibleAssetIds` only gives an in-scene object recognition; it does not reveal its owner, hidden fleet scope, staff assignment, or stored location. A character always knows their own explicitly owned asset.

## Profile knowledge levels

- Seeing a person is not the same as recognizing them. Carry an unidentified person's physical presence/appearance in the scene narration. `recognizedCharacterIds` is only for a character whose identity the POV actually recognizes; it exposes identity, not their private profile. `recordIntroduction()` grants identity only and can be tied to a scene event for rewind.
- `grantCharacterFieldKnowledge(..., 'role')` grants only job/role.
- `'age'`, `'relationships'`, and `'facts'` can be granted independently.
- `grantCharacterProfile()` grants the full profile.
- A character's own complete profile is available to that character.

## Dynamic NPCs and rewinds

- `registerCharacter()` adds runtime-created NPCs to the graph without granting other characters their private profile.
- `rollbackEvent(eventId)` removes an event and the grants caused by it. The app must also remove the event's search chunks and restore the corresponding chat branch.
- Manual field/profile/asset grants accept an optional final `sourceEventId`; use it when a disclosure or observation happened in a particular turn so a rewind can revoke the grant cleanly.
- For a later telling, pass the later telling event ID as `viaEventId` to `recordTelling()` so rewinding the telling removes the grant it created.
- Persist `toJSON()` with each campaign save/branch. Restore the matching snapshot when the user rewinds.

## Prompt construction

- One NPC: pass `perspectiveCharacterId`.
- Shared multi-NPC context: pass `speakerCharacterIds`; the planner uses the intersection of their knowledge.
- NPC-specific dialogue in a multi-person scene: prefer separate per-NPC plans so each receives their own knowledge set.
- Pass `visibleAssetIds` only for objects actually visible in the current scene. Pass `recognizedCharacterIds` for people whose identities are actually recognized. Seeing a stranger does not reveal their name, role, age, or relationships.

When strict mode is active, an unclassified memory or transcript message is blocked. This is the fail-closed behavior that prevents old global lore or private dialogue from becoming universal NPC knowledge.

## v3.6 reranking does not grant knowledge

The v3.6 second-stage ranker runs only after the existing `candidateFilter` has removed chunks the active NPC cannot access. BM25F, graph expansion, RRF, heuristic weights, and LambdaMART can change ordering among permitted candidates; none of them can grant a knowledge edge or make a private chunk eligible. `planContext({ captureRankingDiagnostics: true })` exposes only IDs and numeric features for the candidates that survived the permission filter, not the hidden text of blocked chunks. Keep strict NPC POV identifiers and the knowledge graph connected when integrating the ranker.
