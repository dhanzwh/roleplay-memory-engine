# v3.9 Agent Integration Guide

## Purpose

v3.9 adds two coordinated but independent engines to the existing v3.8 memory stack:

1. **Character Voice & Cultural Consistency** controls each NPC's stable language competence, register, pronouns, and speaker-to-addressee vocabulary.
2. **Narrative Recall & Causal Memory** connects accepted episodic events through explicit, reviewed relationships such as `motivated`, `enabled`, `caused`, and `led-to`.

Both are deterministic TypeScript systems. They do not require a large language model, remote embedding service, network request, or GPU. The roleplay model still writes the dialogue; the engines provide structured constraints and validation.

## 1. Build and persistent state

```ts
import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Imports the integrated memory engine with v3.9 voice and causal-memory sidecars.
const memory = new RoleplayMemoryEngine(); // Creates the local search, episodic, geographic, causal, and voice registries.
const campaignSnapshot = memory.toJSON(); // Serializes all memory sidecars so the host app can save them with the campaign.
```

Persist the complete snapshot with the campaign save. On load, pass the saved object to `RoleplayMemoryEngine.fromJSON()`. The loader accepts v3.9, v3.8, and v3.7 snapshots. Older snapshots receive an empty causal graph and the built-in Satria/Pak Ujang profiles; no historical causal links are invented.

## 2. Character voice: required host call order

The host must identify the actual NPC speaker and the current addressee(s) before asking the roleplay model to generate dialogue. The host must also classify the social context using its scene state. Do not infer the context from the city, country, or local culture.

```ts
const voiceInput = { speakerId: activeNpcId, addresseeIds: [dhanuCharacterId], sceneContext: sceneIsBusiness ? 'professional' : 'daily', environmentLanguage: currentRegionLanguage }; // Passes the exact speaker, target, social context, and local language for diagnostics only.
const voiceDirective = memory.buildVoiceDirective(voiceInput); // Resolves the NPC's stored pronouns, register, address forms, and language restrictions.
const memoryContext = memory.buildContext(latestUserText, { perspectiveCharacterIds: [activeNpcId], strictKnowledge: true }); // Retrieves memories only when the active NPC is explicitly allowed to know them.
const prompt = [baseSystemPrompt, voiceDirective.prompt, memoryContext.memoryBlock].join('\n\n'); // Injects the voice rules and authorized memory context into the NPC generation prompt.
const draft = await roleplayModel.generate(prompt); // Calls the host application's existing roleplay model; this package does not implement model generation.
const voiceCheck = memory.validateGeneratedVoice(draft, voiceInput); // Checks the draft against the exact voice policy used to generate it.
if (!voiceCheck.valid) throw new Error(`NPC dialogue requires repair: ${JSON.stringify(voiceCheck.violations)}`); // Blocks known style violations until the host repairs or regenerates the draft.
```

### Satria Dirgantara

The built-in profile uses these exact rules:

| Context | First person | Address to Dhanu | Forbidden forms |
|---|---|---|---|
| Professional/public | `saya` | `Pak Dhanu` | `gue`, `gua`, `lu`, `lo`, `elo`, `elu` |
| Daily/private/close-friend | `saya` | `kamu` or `Dhan` | Same forbidden forms |

When speaking to Hermawan, Satria uses `Pak Hermawan` in all registered contexts and must never call him `Papah`. Hermawan is Satria's boss, not his father. This preserves the earlier speaker-specific family-address rule in the voice layer too.

This keeps Satria respectful without making every everyday exchange stiff. The daily rule permits a warmer tone, but it does not silently convert him into a `gue/lu` speaker.

### Pak Ujang

The built-in profile registers Indonesian (`id`) and Sundanese (`su`) as fluent/allowed, and Javanese (`jv`) as prohibited. The current region's language is diagnostic only. Visiting Yogyakarta does not add Javanese to his abilities.

The validator has a deliberately small built-in Javanese marker list. Extend that list with reviewed campaign vocabulary if Pak Ujang's generated dialogue contains other Javanese words. This is deterministic phrase detection, not full linguistic or accent recognition.

### Other NPCs, family, and close friends

Only the explicitly supplied Satria and Pak Ujang profiles are seeded automatically. Register a separate profile for every important NPC whose voice must remain consistent. Do not apply one global `no slang` or `always formal` rule to the whole cast.

For a family member or close friend, set their own `defaultRegister`, `firstPerson`, `secondPerson`, `styleTraits`, and `addressRules`. If that character canonically uses `aku/kamu`, `gue/lu`, regional vocabulary, or a distinct accent, encode those facts only in that character's profile. A character's permitted slang must not leak into another speaker's voice.

```ts
memory.voices.registerProfile({ characterId: 'character:example-friend', displayName: 'Example Friend', defaultLanguage: 'id', fluentLanguages: ['id'], allowedCodeSwitchLanguages: [], prohibitedLanguages: [], defaultRegister: 'casual', firstPerson: 'aku', secondPerson: 'kamu', styleTraits: ['playful', 'casual'], allowedFillers: [], forbiddenForms: [], addressRules: [], source: 'user-canon: approved voice description' }); // Registers one separately curated voice instead of copying another NPC's speaking style.
```

If `validateGeneratedVoice()` returns `missing-profile`, the active NPC has no voice canon. Register an explicit profile or let the host choose a reviewed generic profile before accepting that NPC's dialogue. Do not guess the character's accent, language fluency, or slang.

### Multi-NPC scenes

Generate and validate each NPC dialogue segment using that segment's own speaker ID and addressees. Do not validate a message spoken by several NPCs as if it came from one speaker. A shared memory prompt must include all speaking NPC IDs in `perspectiveCharacterIds`; strict retrieval then requires every speaker to be allowed to know each shared memory.

## 3. Narrative Recall & Causal Memory

A place, an event, and a causal relationship are three separate things:

- `placeId` identifies a venue such as Uluwatu Sixth Sense Villa.
- `episodeId` identifies one occurrence, such as the honeymoon or the first son's sixth birthday.
- `CausalMemoryLink` explains an evidence-backed relationship between two episode IDs.

The v3.8 episode store already preserves repeated visits as different episodes. v3.9 adds a graph on top of those events. It never merges two visits merely because their place IDs match.

### Add and review a causal link

New links default to `candidate`. An ordinary NPC prompt cannot retrieve the connection until a trusted reviewer explicitly accepts it. Chronological order alone is not proof of causation.

```ts
const proposedLink = memory.recordCausalLink({ id: 'link:honeymoon-inspired-return', fromEpisodeId: honeymoonEpisodeId, toEpisodeId: birthdayReturnDecisionEpisodeId, relation: 'motivated', evidenceSource: 'lorebook:the family chose the villa because of the honeymoon memory', sourceRefs: ['lorebook:family-birthday-planning'], confidence: 0.95 }); // Stores a review-only proposal linking the honeymoon memory to the later venue decision.
const acceptedLink = memory.reviewCausalLink(proposedLink.id, 'accepted', 'campaign-owner', 'The source explicitly connects the later choice to the earlier honeymoon.'); // Promotes the relationship only after an attributable curator confirms the evidence.
```

Do not create the example link above unless the actual lorebook or conversation explicitly supports that causal relationship. If the only known fact is that two visits happened at the same villa, keep them as separate events with no causal edge.

### Retrieve a causal chain for an NPC

```ts
const recall = memory.recallNarrative(activeEpisodeId, { perspectiveCharacterIds: [activeNpcId], strictKnowledge: true, direction: 'both', maxDepth: 3, maxEpisodes: 8 }); // Retrieves up to eight events within three accepted causal links that the active NPC is allowed to know.
const context = memory.buildContext(latestUserText, { perspectiveCharacterIds: [activeNpcId], strictKnowledge: true, recallFromEpisodeId: activeEpisodeId, narrativeDepth: 3, maxNarrativeEpisodes: 8 }); // Adds budgeted causal neighbors to the normal memory block without bypassing the NPC knowledge filter.
const prompt = [baseSystemPrompt, context.memoryBlock].join('\n\n'); // Gives the model the selected source memories, distinct episode records, and explicit accepted relationship labels.
```

For multi-NPC shared prompts, provide every speaker in `perspectiveCharacterIds`. All listed NPCs must be permitted to know each event in the causal chain. If any NPC lacks access, that event and every edge touching it are excluded.

### Link review and rollback

Use `reviewCausalLink()` to accept, dispute, or reject a proposed relationship. Use `memory.narrative.rollbackEpisode(episodeId, reason)` when the host rewinds an event; every causal link touching that event becomes `retracted` but remains in the audit history.

## 4. Context budget and prompt composition

Causal recall is optional and bounded. It runs only when the host supplies `recallFromEpisodeId`. `narrativeDepth` controls graph hops; `maxNarrativeEpisodes` limits additional events; all selected event text shares the existing context token budget. The final `memoryBlock` includes `NARRATIVE RECALL` only for the events that fit the budget.

A causal link describes a reviewed relationship. The model must not turn `followed-by` or simple chronology into a claim of cause. The prompt says this explicitly, and only accepted links are traversed.

## 5. Voice validation and repair policy

`validateGeneratedVoice()` returns a structured `VoiceValidationResult`. Known forbidden pronouns and registered prohibited-language markers make `valid` false. The host should repair or regenerate the specific NPC segment, then validate it again. Do not silently replace words with string substitution when doing so could change meaning or dialogue intention.

The built-in detector is intentionally limited. It can detect configured forms such as Satria's `gue/lu` and common Javanese markers for Pak Ujang, but it cannot reliably identify every dialect, accent, idiom, or grammatical pattern. Add reviewed vocabulary and pair-specific rules as the campaign's voice canon grows.

## 6. Persistence, migration, and source protection

- `RoleplayMemoryEngine.toJSON()` writes snapshot version 3 with voice and causal sidecars.
- `RoleplayMemoryEngine.fromJSON()` accepts versions 1, 2, and 3.
- v3.8 saves retain their episodes and geography; they gain the two v3.9 sidecars with safe initial defaults.
- v3.7 saves retain their source records and gain default geography, episodes, voices, and an empty causal graph.
- The immutable source lorebook is never rewritten, normalized, or stored inside these generated package files.

## 7. Integration checklist

- [ ] Register voice profiles for important NPCs before generating their dialogue.
- [ ] Supply the actual speaker ID and addressee IDs for every NPC segment.
- [ ] Supply scene context from the host scene state; do not infer formality from location.
- [ ] Validate each generated NPC segment with `validateGeneratedVoice()`.
- [ ] Record episodes with stable event IDs; do not reuse a place ID as an episode ID.
- [ ] Add causal links only when evidence supports the relationship.
- [ ] Review candidate causal links before ordinary recall can use them.
- [ ] Supply all shared speakers to strict narrative recall.
- [ ] Persist the v3.9 snapshot with the campaign save.
- [ ] Run the real-corpus test separately against the user's unchanged lorebook after integration.

## 8. Build and tests

Run strict TypeScript compilation with `tsc --noEmit`. Run `narrativeVoice.test.ts` plus the existing non-real-corpus test programs. The real-corpus integration test needs the original lorebook path and is intentionally not run against a synthetic replacement.
