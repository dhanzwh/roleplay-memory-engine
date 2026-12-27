# Roleplay Memory Intelligence Engine v3.9 Design

## Design objective

v3.9 expands the deterministic memory system in two directions that solve different but connected roleplay problems:

- **Voice consistency:** an NPC must retain their own register, pronouns, language competence, and speaker-target relationship style.
- **Narrative continuity:** a recalled event may connect to earlier causes and later consequences, but only through explicit, reviewed relationships and only when the active NPC is allowed to know every event.

No large-model reasoning is required for profile lookup, language permission, graph traversal, persistence, or validation. The generative roleplay model remains responsible for composing natural dialogue from the structured instructions.

## Character Voice & Cultural Consistency

`characterVoice.ts` defines `CharacterVoiceProfile`, `VoiceAddressRule`, `VoiceResolutionInput`, `VoiceDirective`, and `VoiceValidationResult`.

A voice profile is keyed by canonical character ID and contains:

- default language and explicitly fluent languages;
- permitted code-switch languages and prohibited languages;
- default register and pronoun choices;
- stable delivery traits and optional fillers;
- global forbidden speech forms;
- pair-specific address rules selected by addressee ID and scene context;
- source provenance for the profile.

The resolver never chooses a language simply because the character is physically visiting a region. `environmentLanguage` is diagnostic only. The app supplies `sceneContext`, so a business meeting can use a professional rule while a relaxed family scene uses that NPC's own daily or intimate rule.

### User-specified seed profiles

**Satria Dirgantara** is seeded as an Indonesian-speaking, respectful professional/friend. Toward Dhanu, professional/public contexts use `saya` and `Pak Dhanu`. Daily/private/close-friend contexts use `saya` and `kamu` or `Dhan`. The profile forbids `gue`, `gua`, `lu`, `lo`, `elo`, and `elu` toward Dhanu and globally for this seeded profile. Toward Hermawan, Satria must use `Pak Hermawan` and must never use the family-only `Papah` address.

**Pak Ujang** is seeded as fluent in Indonesian and Sundanese. Sundanese is permitted as natural code-switching, but Javanese is prohibited. His current location cannot change that language competence. The default profile does not force Sundanese words into every sentence.

Other NPCs are not assigned invented accents or habits. Their profiles must be registered from lorebook/user canon. An unprofiled speaker is reported as `missing-profile` and its generated segment fails voice validation until the host configures a reviewed profile.

### Validation boundary

The current post-generation guard checks exact configured forbidden forms and a small curated Javanese marker list. It is a deterministic lexical backstop, not general accent or language understanding. Campaign-specific dialect markers should be added only after they are reviewed. Validation should be performed per NPC segment, never over a mixed-speaker response as if one NPC wrote every line.

## Narrative Recall & Causal Memory

`narrativeCausality.ts` stores directed links between existing `EpisodicMemoryRecord` IDs. A link contains:

- source and target episode IDs;
- a typed relationship (`caused`, `enabled`, `motivated`, `triggered`, `resulted-in`, `led-to`, `prevented`, `followed-by`, `learned-from`, or `strengthened`);
- candidate/accepted/disputed/rejected/retracted review state;
- evidence source, references, confidence, reviewer, and recording time.

New links default to `candidate`. Accepting a link requires reviewer attribution. Ordinary recall walks only accepted links. Chronological order is never automatically promoted to causation.

### Recall algorithm

Recall uses bounded breadth-first traversal over accepted links. The host supplies a seed episode, direction, maximum depth, and maximum event count. The algorithm resolves every candidate endpoint against the episode store, then filters events through the existing episodic knowledge gate before graph traversal. With strict mode enabled, every requested NPC must be explicitly allowed to know each returned event. An inaccessible endpoint removes its link from the recall graph.

The search is deterministic and bounded by `maxDepth` and `maxEpisodes`. It does not use embeddings or a generative model. Event records remain separate from their shared place IDs.

### Rollback

When an episode is rewound, `rollbackEpisode()` marks every causal link touching that episode as `retracted`. It retains the link for audit but removes it from accepted recall. The host should coordinate this with the existing world-state and character-mind rollback operations.

## Integration into RoleplayMemoryEngine

The facade exposes `voices` and `narrative`, plus these app-facing methods:

- `buildVoiceDirective(input)`;
- `validateGeneratedVoice(text, input)`;
- `recordCausalLink(input)`;
- `reviewCausalLink(linkId, decision, reviewerId, note)`;
- `recallNarrative(seedEpisodeId, options)`.

`buildContext()` supports `recallFromEpisodeId`, `narrativeDepth`, and `maxNarrativeEpisodes`. Causal recall is opt-in. Its extra event text shares the same token budget as source memories and ordinary episodes. Only budgeted events and their connecting accepted links appear in the final prompt block.

## Snapshot schema

The campaign memory snapshot advances to version 3 and includes:

- source-backed memory records and incremental index manifest;
- episodic event records;
- canonical geographic registry;
- narrative causal-link snapshot;
- character voice profile snapshot.

Migration accepts v3.8 snapshot version 2 and v3.7 snapshot version 1. Existing events and geography survive v3.8 migration. Older saves receive the seeded Satria/Pak Ujang voice profiles and an empty causal graph. The migration does not invent past causal relationships.

## Source protection

The original lorebook remains immutable. Voice profiles, causal links, review decisions, derived indices, and snapshots are separate generated data. No engine method writes into the source lorebook. The real corpus is not included in the distributable ZIP.
