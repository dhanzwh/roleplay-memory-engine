# v4.7 — World, Character & Knowledge Evolution

## Purpose

v4.7 makes long-running roleplay worlds evolve over fictional time. It extends the existing temporal world-state engine and existing NPC/knowledge stores. It does not create a second memory engine, a second location resolver, a second current-scene engine, or a second relationship graph.

The engine is campaign-agnostic. All entity IDs, roles, project names, characters, places, and timeline facts belong to the host campaign/session. No sample character or project is seeded by default.

## The three evolution layers

### 1. World state and durable entity evolution

TemporalWorldStateEngine is the canonical store for durable, time-varying world facts. It supports entities of kind:

- character, organization, project, place, scene, situation, asset, event, and other.

An entity is registered once with a stable ID, name, aliases, source, and review state. Changing properties are represented by facts, not by repeatedly overwriting the entity. Useful predicates include PHASE, STATUS, LOCATION, OWNER, OCCUPANT, CONDITION, STAFFING, CAPACITY, RELATIONSHIP, and campaign-specific predicates.

Each fact keeps:
- Stable fact and subject IDs.
- Fictional validFrom and optional validTo time.
- Real recordedAt time.
- Source, assertion/evidence class, confidence, and review status.
- A lifecycle state: planned, active, superseded, cancelled, or disputed.

To advance a fact, use supersedeFact or activate an explicitly recorded plan. The older fact remains queryable for earlier story dates. A plan is not current reality until activated. Time passing alone never completes a project, changes a property's owner, moves a character to a new place, or finishes construction.

renderEvolutionContext selects explicitly requested entity IDs and exact accepted entity mentions in the current query, then includes bounded accepted project/situation context. It renders only facts valid at the supplied fictional time. The host should pass activeWorldEntityIds for important ongoing entities that may not be named in the latest turn.

#### Reusing existing identity and scene systems

- For geography, reuse IDs from GeographicIdentityRegistry. RoleplayMemoryEngine syncs already-registered geographic locations into the temporal world entity registry using the same IDs, so a known venue can receive evolving state without creating a second location identity. The temporal world registry is not a replacement place-name resolver.
- For active scene location, presence, travel intention, arrival, and departure, keep using NarrativeContinuityEngine. Do not duplicate current-scene movement as world facts.
- For visits or events at a location, keep using EpisodicMemoryStore. A venue and each visit to that venue remain distinct.
- For long-term subjective beliefs, emotions, intentions, and opinions, keep using characterMind.ts. NpcProfileEvolution is for durable behavioral development, not moment-to-moment mood.

### 2. NPC personality and relationship evolution

NpcProfileRegistry retains stable profile dimensions: personality, traits, values, motivations, fears, habits, emotional triggers, decision style, social behavior, boundaries, contradictions, and relationship context.

NpcProfileEvolution stores changes as reviewed, source-backed operations:
- Fields: role and the stable personality/profile dimensions.
- Operations: add, remove, replace.
- Fictional effective interval: effectiveFrom / effectiveTo.
- Provenance: source, event IDs, confidence, review state, and notes.

New evolution proposals default to candidate. They do not affect generated identity context until accepted. Accepted changes are applied only when their effective interval includes the current fictional time. A character may develop gradually, retain contradictions, or change direction; profile dimensions are guidance rather than deterministic scripts.

The existing SocialRelationshipGraph is still the only relationship graph. Edges can start at a fictional time and later end while preserving historical relationships. Directed relations are not silently mirrored. Address terms and honorifics never create kinship.

### 3. NPC knowledge provenance

RoleplayKnowledgeGraph distinguishes:
- Confirmed/directly observed knowledge.
- Reported or told information, attributed to the source character.
- Rumors, explicitly unverified.
- Inferences, explicitly marked as the character's conclusion.

recordReport rejects a reporter who does not already know the information being transmitted. Historical telling requires a separately registered, timestamped utterance event as its viaEventId; the original secret event's date is not a substitute for when the conversation happened. recordRumor never promotes rumor to objective world canon. recordInference requires the character to already know every supporting knowledge ID. Knowledge grants retain source events and are filtered by the supplied fictional time. Historical retrieval fails closed for private grants without a source event or usable event timestamp; explicitly timeless manual/public grants and public facts without an event timestamp remain available.

The host should use the timestamped event/utterance and report APIs. Reports, rumors, and inferences require a parseable fictional time at the integration boundary. Reports and inferences verify that their source character knew the evidence at that fictional time. A telling must cite the separate conversation event, and the source must already know the told information by then.

Perspective permissions remain separate from identity injection:
- activeSpeakerIds / identityCharacterIds select whose stable identity and relationship context is needed.
- perspectiveCharacterIds selects whose private event-knowledge ledger and eligible memories may be used.
- Do not use a speaker ID as permission to read every private event.
- Do not transfer one NPC's knowledge to another because they share a scene, family, workplace, or relationship. For a historical telling, create a separate conversation/utterance event with its actual fictional timestamp and pass that event ID as viaEventId. An undated telling cannot establish when the recipient learned the information.

## Fictional time and age

Always provide an authoritative storyTimeAnchor for the active roleplay scene. It must be fictional story time, never message creation time, database time, or the computer's real clock.

For character age:
1. Store birthDate only when the source actually provides it. Age is derived from that date at the requested fictional date.
2. When only an age at a known date is established, store an ageAnchor.
3. If the birthday is not established, the engine preserves the recorded age anchor and explicitly says the exact current age is unknown. It does not invent a birthday.
4. When a birthday month/day is explicitly established, the host may provide birthdayMonthDay with the age anchor so age can be advanced accurately.

Example age anchor (fictional example only):

~~~ts
{
  id: 'character:child',
  kind: 'character',
  name: 'Child',
  source: 'explicit campaign canon',
  reviewStatus: 'accepted',
  ageAnchor: { years: 6, asOfDate: '2026-12-27' }
}
~~~

If no birthday is known, the engine must not claim the child is seven on an arbitrary later date. It reports that six was the last explicitly recorded age and asks the host/campaign to establish the birthday before exact age progression is calculated.

## Host integration contract

A host should build context with separate IDs and the fictional clock:

~~~ts
const context = engine.buildContext(latestRoleplayTurn, {
  storyTimeAnchor: {
    date: activeScene.fictionalDate,
    timeZone: activeScene.timeZone,
    sceneId: activeScene.id,
  },
  perspectiveCharacterIds,
  identityCharacterIds: activeSpeakerIds,
  activeWorldEntityIds: importantProjectPlaceSituationIds,
  includeWorldEvolution: true,
  includePlannedWorldChanges: false,
  strictKnowledge: true,
});
~~~

MemoryV4HostManager exposes host mutation APIs for entities, facts, profile evolutions, relationship endings, and knowledge reports/rumors/inferences. The server routes are versioned under /api/memory-v4/:sessionId/.

## AI-agent operating rules

At each completed user turn and relevant assistant scene transition:

1. Detect whether the source introduces or changes a durable character, organization, project, place condition, asset, situation, or long-running scene. Reuse existing IDs. Create a world entity only when it has continuing identity or state worth tracking.
2. Reuse the exact canonical location ID already in GeographicIdentityRegistry. Do not create a second competing location identity.
3. Reuse NarrativeContinuityEngine for the current scene, presence, intention, departure, and arrival. Reuse episodic memory for completed visits and events.
4. For an explicit, completed world change, record an accepted source-backed fact with the correct fictional validFrom. For an intention or proposed future action, record a planned fact instead. Never mark a planned factory phase as completed.
5. When a current state changes, supersede the old fact or activate a plan, preserving the history. Do not overwrite or delete the previous state merely because a newer state exists.
6. Keep derived or uncertain discoveries as candidates. Only explicit user canon or reviewed host decisions should be accepted.
7. On a character's meaningful sustained behavioral change, propose a personality evolution linked to the events/experiences supporting it. Do not convert one temporary mood into a permanent trait.
8. Register relationship changes only when supported. End an edge rather than deleting history. Never infer an inverse relation or kinship from an honorific.
9. Record what each NPC directly witnessed, was told, read, heard, inferred, or only heard as rumor. A report is not confirmation. A rumor is not objective canon.
10. Supply a fictional scene clock every turn. If the date advances, derive ages only from exact DOB or a sufficiently complete age anchor.
11. When the user corrects a world fact, character fact, relationship, or report, preserve the correction source and review/reconcile the old record rather than silently discarding provenance.
12. Keep original lorebook bytes immutable. All entities, facts, sidecars, and snapshots belong in derived session storage.

## Persistence and compatibility

- Engine campaign snapshot is version 5.
- Temporal world-state snapshot is version 2.
- NPC profile snapshot is version 2.
- Social relationship snapshot is version 2.
- Knowledge graph snapshot is version 2.
- RoleplayMemoryEngine.fromJSON accepts older campaign snapshots and initializes missing v4.7 sidecars as empty registries. The host must create a rollback backup before persisting a migration.
- The original lorebook remains unchanged. No private campaign file is committed to the engine repository.

## Known limits

- The engine does not autonomously decide that a construction project has advanced. The host/agent must detect a source-backed transition and call the relevant API.
- The engine does not fabricate unknown birthdays or automatically infer exact ages from an age number alone.
- New entities and profile changes should be reviewed before becoming canon; no dedicated visual review panel is included in this milestone. The host APIs support review operations.
- A time-based knowledge grant can be filtered only when its source event has a usable story time. Missing time remains unknown rather than being backfilled from the computer clock.
- No campaign lorebook is automatically loaded into a live session by this repository change. The host must run its existing read-only lorebook sync and register/evaluate entities through its normal session workflow.

## Verification

The v4.7 regression suite covers world/project state history, exact DOB age calculation, age-anchor uncertainty, review gating, personality changes over time, relationship lifecycle, knowledge provenance, and snapshot/context persistence. Run:

~~~bash
npm run audit:repo
npm run check
npm test
~~~
