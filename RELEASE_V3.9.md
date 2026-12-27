# Release v3.9

## Character Voice & Cultural Consistency

- Adds curated speaker profiles with default language, fluent languages, code-switch permissions, prohibited languages, register, pronouns, style traits, and source provenance.
- Adds per-addressee/per-scene address rules so one NPC can speak formally in professional settings and more naturally in daily scenes without adopting another NPC's slang.
- Seeds Satria Dirgantara with `saya/Pak Dhanu` in professional contexts and `saya/kamu` or `Dhan` in daily contexts; `gue/gua/lu/lo/elo/elu` are prohibited for his dialogue toward Dhanu.
- Seeds Pak Ujang as Indonesian/Sundanese bilingual and explicitly prohibits Javanese. Visiting a Javanese-speaking region does not grant language competence.
- Adds post-generation voice validation and flags NPCs with no curated profile rather than borrowing another character's voice.
- Documents that the phrase-based language guard is a lexical backstop, not full accent recognition or semantic language identification.

## Narrative Recall & Causal Memory

- Adds a directed graph connecting existing episode IDs through explicit causal/narrative relations.
- New causal links default to candidate and require reviewer attribution before acceptance.
- Adds bounded breadth-first recall by direction, maximum depth, and maximum number of events.
- Applies the existing episodic knowledge filter to every graph node before causal traversal; inaccessible events and their edges are excluded.
- Adds causal-edge rollback when a linked episode is rewound, retaining retracted links for audit.
- Integrates opt-in causal recall into `RoleplayMemoryEngine.buildContext()` under the shared token budget.

## Persistence and compatibility

- Advances the campaign snapshot to version 3.
- Preserves v3.8 version-2 snapshots and v3.7 version-1 snapshots through migration.
- Seeds voice profiles and an empty causal graph when loading older campaigns; it does not invent causal history.

## Verification

- Strict TypeScript compilation passed.
- All 11 executable non-real-corpus regression programs passed, including the new voice and causal-memory suite.
- The final distributable was extracted into a clean directory and rebuilt/tested there.
- The original lorebook was not present in the v3.8 upload, so real-corpus integration was not run. The source lorebook remains untouched and is not included in this package.
