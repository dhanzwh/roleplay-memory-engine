# AI Coding-Agent Integration Contract — v3.8

This guide is written for an AI coding agent that will connect the TypeScript modules to the user's roleplay application. Follow the call order and safety rules exactly. The original lorebook is immutable and must never be rewritten, normalized, reformatted, or exported as modified text.

## 1. What v3.8 solves

v3.8 adds two linked capabilities:

1. **Episodic memory identity:** a place is a reusable entity, while every visit or occurrence is a separate event. The same villa can be visited on a honeymoon and again for a child's sixth birthday without those visits becoming one memory.
2. **Geographic identity lock:** countries have stable IDs. Sweden is `country:SE`; Switzerland is `country:CH`. The resolver accepts exact country names and explicitly registered aliases, never fuzzy spelling or sound similarity. The engine filters both episodic results and ordinary BM25 memory hits when a query explicitly establishes a country or registered location.

The engine remains deterministic and local. v3.8 adds no large model, hosted embedding service, GPU dependency, vector database, or network request.

## 2. Required application call order

Use this order for each roleplay response:

1. Identify the active NPC speaker(s) and the user's current turn.
2. Supply the correct scene, speaker, audience, and character-knowledge metadata to the existing memory / knowledge layers.
3. Call `engine.buildContext()` with the original user query and the active NPC perspective.
4. Inject `context.memoryBlock` into the roleplay prompt without removing its event IDs, country labels, source labels, or review status.
5. Generate the draft response.
6. If `context.countryLockIds` is not empty, call `engine.validateGeneratedGeography()` on the draft before displaying it.
7. If validation fails, reject or repair the draft and validate the corrected draft again. Do not merely log the mismatch and display the invalid response.
8. Persist `engine.toJSON()` with the campaign save.

Do not bypass this pipeline by sending the unfiltered original transcript or raw BM25 results directly to the NPC model. That would bypass the retrieval, event, and knowledge boundaries.

## 3. Initialize the engine

```ts
import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Imports the app-facing controller for source memories, episodic events, and geographic identity.
const engine = new RoleplayMemoryEngine(); // Creates the local memory engine with the default offline country registry and an empty event ledger.
```

The default registry includes all 249 ISO 3166-1 alpha-2 country / territory identities. It includes reviewed aliases for Sweden (`Swedish`, `Swedia`), Switzerland (`Swiss`), and Indonesia (`Indonesian`). It does not invent demonyms for every country. Add verified local aliases through the registry when the lorebook uses another name.

## 4. Register exact locations

Countries are pre-seeded, but the application must register the locations actually used by its lorebook and campaign. Register locations from trusted source material, not from model guesses.

```ts
engine.geography.registerLocation({ // Adds one exact place identity to the registry used by event extraction and country validation.
  id: 'location:city:stockholm', // Supplies a stable canonical ID that does not depend on spelling in a later conversation.
  kind: 'city', // Declares that this record is a city rather than a country, venue, or region.
  canonicalName: 'Stockholm', // Defines the exact city name that can be recognized in source text and user queries.
  countryId: 'country:SE', // Links the city to Sweden using the stable ISO-based country ID.
  aliases: [], // Adds no alternate name until the app has a source-backed alias to register.
  source: 'verified campaign canon', // Records the source used to establish the city-to-country relationship.
}); // Completes the Stockholm registration before importing or retrieving trips there.
engine.geography.registerLocation({ // Registers the supplied example villa as a place, separate from each visit event.
  id: 'location:venue:uluwatu-sixth-sense-villa', // Uses the stable venue ID pre-seeded in the default registry; re-register only when intentionally updating metadata.
  kind: 'venue', // Marks this entity as a venue rather than a trip or occasion.
  canonicalName: 'Uluwatu Sixth Sense Villa', // Uses the wording supplied in the campaign canon as the canonical display name.
  countryId: 'country:ID', // Anchors the villa to Indonesia using the default ISO country seed.
  parentId: 'location:region:bali', // Places the venue inside the already registered Bali region.
  aliases: [], // Keeps aliases empty until a trusted source confirms another venue spelling.
  source: 'user-provided campaign canon', // Records why this venue-to-country mapping is trusted.
}); // Finishes the location registration; registering a place does not create a visit memory.
```

The default registry already includes the example Bali region and Uluwatu venue from the user's supplied wording. The first block demonstrates how to add a new city. Do not call `registerLocation()` repeatedly on an existing ID unless you intentionally mean to replace that record; use a stable initialization routine that checks `getLocation()` first.

## 5. Create two visits to the same place

Do not use the location ID as the event ID. A location can host any number of distinct visits.

```ts
const honeymoon = engine.recordEpisode({ // Creates the first visit as its own event, even though the venue may host other visits.
  id: 'episode:dhanu-nadia:uluwatu-honeymoon', // Supplies a stable event ID that is different from every other visit to this villa.
  kind: 'visit', // Classifies the occurrence as a visit rather than as the reusable place itself.
  title: 'Dhanu and Nadia honeymoon at Uluwatu', // Gives this event a distinctive title for retrieval and prompt context.
  placeId: 'location:venue:uluwatu-sixth-sense-villa', // Links the event to the canonical villa without making the villa ID the event ID.
  placeName: 'Uluwatu Sixth Sense Villa', // Preserves the source-backed venue name for rendering.
  countryId: 'country:ID', // Supplies Indonesia explicitly; the engine also validates this against the registered venue.
  purpose: 'honeymoon', // Distinguishes why the characters visited on this occasion.
  occasion: 'honeymoon', // Stores the specific occasion as an event attribute.
  participants: ['character:dhanu', 'character:nadia'], // Includes only characters explicitly confirmed to have attended.
  timeLabel: 'honeymoon period', // Preserves the story period if the exact fictional date is not known.
  status: 'completed', // Marks the event completed only because the source canon confirms the trip happened.
  reviewStatus: 'accepted', // Allows the verified event to enter ordinary prompt retrieval.
  access: { visibility: 'public' }, // Marks the memory public only when the campaign canon or host app confirms that access level.
  sourceRefs: ['lorebook:honeymoon-memory'], // Points to the exact source section supporting this event.
}); // Saves the first independent visit.
const sixthBirthday = engine.recordEpisode({ // Creates a second occurrence at the same venue without overwriting or merging the honeymoon.
  id: 'episode:dhanu-family:uluwatu-first-son-sixth-birthday', // Supplies a different stable event ID for the child's birthday celebration.
  kind: 'celebration', // Classifies this occurrence as a celebration rather than a generic repeat visit.
  title: 'First son's sixth birthday at Uluwatu', // Distinguishes the occasion in retrieved context.
  placeId: 'location:venue:uluwatu-sixth-sense-villa', // Reuses the same canonical place ID because the physical venue is unchanged.
  placeName: 'Uluwatu Sixth Sense Villa', // Keeps the place name identical so retrieval can group by venue when needed.
  countryId: 'country:ID', // Maintains the same verified country identity as the first visit.
  purpose: 'family birthday celebration', // Explains why the family returned to this venue.
  occasion: 'first son's sixth birthday', // Preserves the unique milestone that separates the two memories.
  participants: ['character:dhanu', 'character:nadia'], // Adds only confirmed attendees; add the child and other relatives only when source evidence supports it.
  timeLabel: 'first son's sixth birthday period', // Preserves the story chronology when an exact date is unavailable.
  status: 'completed', // Marks the birthday visit completed only if the canon states that it happened.
  reviewStatus: 'accepted', // Makes the verified memory available to normal context retrieval.
  access: { visibility: 'public' }, // Applies the campaign's actual visibility policy; do not make private family memories public by default.
  sourceRefs: ['lorebook:first-son-sixth-birthday'], // Links this event to its own source reference rather than the honeymoon source.
}); // Saves the second independent visit.
const allVisits = engine.findVisits('location:venue:uluwatu-sixth-sense-villa'); // Retrieves both visit events by their shared place ID without collapsing their identities.
```

If exact dates are known, prefer `startTime` and `endTime` in Unix milliseconds for fictional story time. If only a relative label is known, preserve it in `timeLabel`; do not invent a calendar date.

## 6. Extract candidate episodes from existing memories

The automatic local extractor only creates **review candidates**. It recognizes a registered exact place and an explicit bounded occasion cue, such as honeymoon / bulan madu or birthday / ulang tahun. It does not infer all attendees, exact dates, or completion.

```ts
const suggestions = engine.discoverEpisodeCandidates({ // Scans accepted lorebook and manual memory records for exact registered places plus explicit event cues.
  sourceTypes: ['immutable-lorebook', 'manual'], // Restricts scanning to immutable source canon and curator-entered records by default.
  maxCandidates: 5000, // Places a deterministic cap on extraction work for large memory corpora.
}); // Returns review-only event suggestions and upserts stable IDs rather than multiplying duplicates on repeated scans.
const needsReview = suggestions.filter(episode => episode.reviewStatus === 'candidate'); // Selects suggestions that must be checked by the host app or a human curator.
```

If the app explicitly wants to scan user-authored RP messages too, opt in to `user-turn` and review the result. Do not scan assistant-generated narration as if it were authoritative canon unless a trusted adjudication flow has accepted it.

```ts
const conversationSuggestions = engine.discoverEpisodeCandidates({ // Extends discovery to user-authored roleplay messages only when the application has a review workflow.
  sourceTypes: ['immutable-lorebook', 'manual', 'user-turn'], // Allows player-authored dialogue/actions to become candidate evidence while excluding assistant-turn output.
  includeUnreviewedSources: true, // Makes candidate user-turn records eligible for suggestion but does not approve any resulting episode.
  maxCandidates: 2000, // Caps the additional scan to keep ingestion predictable.
}); // Stores each result with reviewStatus=candidate and status=unknown until the app confirms the details.
```

The local extractor requires the exact registered place phrase in the same sentence as the occasion cue. If the text says "we went there again" without naming the venue, the extractor intentionally does not guess. Resolve the reference through the host app's conversation/entity context and create or link the episode explicitly.

Before approving a candidate, verify its place, purpose, occasion, participants, timing, completion state, source reference, and access metadata. A candidate is not canon merely because a rule matched a phrase.

## 7. Link RP messages to an episode

Create or resolve the event first, then ingest the exact source message with its `episodeId`. That adds an event boundary to the memory fingerprint and duplicate-grouping key, so otherwise identical notes from different visits cannot be consolidated across episodes.

```ts
const visitMessage = engine.ingest({ // Stores the original user-authored message while attaching its segment to the already-created visit.
  id: 'chat:message:8472', // Supplies the host application's stable message ID so later edits update this record instead of duplicating it.
  sourceType: 'user-turn', // Identifies this as a player message rather than assistant-generated narration.
  text: 'We went back to Uluwatu Sixth Sense Villa for our first son’s sixth birthday.', // Supplies the exact source text; do not rewrite or normalize it before ingestion.
  kind: 'event', // Gives the memory classifier a trusted event hint from the host application.
  episodeId: sixthBirthday.id, // Links this exact message to the birthday visit, not to the shared venue or honeymoon episode.
  reviewStatus: 'accepted', // Sets the correct review state only if the host's evidence policy accepts this player-authored statement as canon.
  access: { visibility: 'public' }, // Applies the app's actual event visibility, not an assumed default.
}); // Updates the memory ledger and incremental search index without changing the original chat message.
```

If the application ingested the message before resolving the episode, re-ingest the same stable source ID after creating the episode and pass `episodeId`. The engine will replace the derived segment for that source ID. Do not invent a new source ID for the same message revision.

## 8. Build the NPC context and enforce country identity

Call `buildContext()` after the application has identified who is speaking. Pass every NPC that will receive the same generated answer when strict shared-audience privacy is required.

```ts
const activeNpcId = 'character:nadia'; // Supplies the canonical ID of the NPC whose in-character response is being generated.
const context = engine.buildContext('Remember our snowy escape in Sweden with Nadia.', { // Retrieves source memories and independent episodes relevant to the exact current turn.
  perspectiveCharacterIds: [activeNpcId], // Limits private event retrieval to knowledge Nadia is explicitly allowed to possess.
  strictKnowledge: true, // Enables fail-closed knowledge filtering for both source memories and episodic events.
  maxEpisodes: 8, // Allows several distinct relevant events while keeping the number of event records bounded.
  tokenBudget: 5000, // Reserves a maximum memory token budget; provide countTokens below when the host tokenizer is available.
}); // Returns the exact memory block, event list, country lock IDs, warnings, and token accounting for this generation.
const systemMemoryInstruction = context.memoryBlock; // Injects the assembled context without removing its separate event titles, country labels, or evidence status.
```

A query containing `Sweden` resolves to `country:SE`; `Swedish` and the registered alias `Swedia` resolve to the same ID. `Switzerland` and `Swiss` resolve to `country:CH`. The engine filters Switzerland episodes and normal source-memory hits from a Sweden-only query. It also derives a country lock from an exact registered city or venue mentioned in the query, such as Stockholm or a registered Bali villa.

If a query explicitly asks to compare Sweden and Switzerland, both may be included. The host must not collapse a deliberate comparison into a one-country lock.

### Validate the generated draft before displaying it

```ts
const draft = await roleplayModel.generate({ systemMemoryInstruction, userMessage: originalUserMessage }); // Generates the response using the filtered memory block and the unchanged current user message.
const geographyCheck = context.countryLockIds.length ? engine.validateGeneratedGeography(draft, context.countryLockIds) : { valid: true, mentionedCountries: [], mismatches: [] }; // Validates exact country names and registered demonyms only when the current turn has a canonical country lock.
if (!geographyCheck.valid) { // Enters the correction path whenever the response contains an unrequested different country.
  throw new Error(`Reject generated draft and regenerate with geographic correction: ${geographyCheck.mismatches.map(item => item.reason).join('; ')}`); // Prevents an invalid Sweden-to-Switzerland substitution from reaching the user.
} // Ends the geographic hard-validation branch.
displayRoleplayResponse(draft); // Displays only a draft that passed the geographic identity check.
```

The sample `roleplayModel.generate()` and `displayRoleplayResponse()` are host-app placeholders, not exports from this repository. Your coding agent must replace them with the actual model and UI APIs. In production, prefer a bounded regenerate/repair retry and fail closed after the retry limit rather than throwing an unhandled application error.

A string validator cannot detect every possible geographic paraphrase. The host should also retain the event's canonical `countryId`, city/place ID, and exact source excerpt in its structured prompt metadata.

## 9. Diagnose the original BM25 behaviour

Do not assume that the lorebook being large automatically made BM25 incorrect. BM25 is a ranked lexical retrieval method, not a structured event database or a geographic truth validator.

The inspected `lorebookSearch.ts` implementation has these relevant characteristics:

- The default candidate pool is 150 per retriever and the default final result limit is 60. A relevant paragraph can be absent from the candidate pool even when it exists in the source.
- Query processing can use token forms, stemming / slang handling, synonym expansion, fuzzy expansion, pseudo-relevance feedback, and time/place boosts. These improve recall but can also introduce nearby candidates that must be checked against exact entity constraints.
- The configured fuzzy term threshold is 0.6 and up to three fuzzy alternatives can be added per term. This is not proof that the word `Sweden` was changed into `Swiss`; it means approximate lexical alternatives are part of the candidate-generation stage.
- The engine ranks chunks. Unless the source is already structured as separate events, two memories about the same villa can share many terms and be hard to distinguish using location-heavy queries.
- A retrieved chunk is not a hard instruction to the generator. The model may still substitute a country, entity, person, or event unless canonical constraints and output checks are applied.

Possible contributors to the Sweden/Switzerland mistake include overly broad chunk boundaries, a crowded top-k candidate pool, shared terms such as snowy / escape / trip, fuzzy or pseudo-relevance candidate expansion, insufficient country metadata, excessive context, or a model-generation substitution after retrieval. Without the original lorebook, exact query, retrieval trace, and generated prompt, the specific cause cannot be proven.

The v3.8 defence is layered: exact registered country and place identities, event-level location filters, post-retrieval country filters for ordinary BM25 hits, a compact prompt country lock, and generated-output validation. Increasing the context window or raising BM25 `limit` alone would not provide these identity guarantees.

## 10. Persistence and migration

Save the full engine snapshot with the campaign state. The v3.8 snapshot uses `version: 2` and contains source memory records, index manifest, episodic store, and geography registry. `RoleplayMemoryEngine.fromJSON()` still accepts the v3.7 `version: 1` snapshot and initializes empty episodes plus the default geography registry.

```ts
const campaignMemorySave = engine.toJSON(); // Captures memory records, incremental-index manifest, episodes, and country/location identities as derived campaign data.
await campaignDatabase.save('roleplay-memory-v3', campaignMemorySave); // Persists the JSON snapshot using the host app's database API.
const loadedSnapshot = await campaignDatabase.load('roleplay-memory-v3'); // Loads the previously saved snapshot from the host app's database.
const restoredEngine = RoleplayMemoryEngine.fromJSON(loadedSnapshot); // Restores and validates the source memories, event IDs, location hierarchy, and country aliases.
```

`campaignDatabase.save()` and `campaignDatabase.load()` are host-app placeholders. Keep snapshots separate from the raw lorebook file. Never serialize the contents back into the original lorebook path.

## 11. Required integration checks

- [ ] Two Uluwatu visits use the same `placeId` and different `episodeId` values.
- [ ] Honeymoon search retrieves the honeymoon episode, not the sixth-birthday visit.
- [ ] Sixth-birthday search retrieves the birthday episode, not the honeymoon visit.
- [ ] Identical text attached to different `episodeId` values is not grouped as an exact duplicate.
- [ ] A query for Sweden excludes Switzerland episodes and Switzerland source-memory hits.
- [ ] `Swedish` resolves to `country:SE`; `Swiss` resolves to `country:CH`.
- [ ] A Stockholm query can infer `country:SE` from the exact registered city ID.
- [ ] A generated sentence mentioning Switzerland fails validation when Sweden is the only allowed country.
- [ ] An explicit Sweden-versus-Switzerland comparison can allow both country IDs.
- [ ] Strict NPC mode hides private episodes unless every NPC in the shared audience has an explicit grant.
- [ ] Unreviewed event candidates never appear in ordinary prompts.
- [ ] v3.7 campaign snapshots load without losing source memory records.
- [ ] The original lorebook file hash is identical before and after indexing and tests.

## 12. Code-comment standard

Every new or modified executable line in the v3.8 TypeScript modules and tests carries a plain-language comment. Preserve that style when extending the modules. Comments must tell the integration agent what the operation does, why it exists, and which host-supplied ID or permission rule it depends on. Do not remove the comments merely because the types appear self-explanatory.
