import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Imports the full source-backed context engine used by the application.
import { EpisodicMemoryStore } from './episodicMemory'; // Imports the event store so detached episodic results are tested independently.
import { LorebookSearch } from './lorebookSearch'; // Supplies an empty deterministic lexical index for direct prompt-planner regression.
import { planContext } from './contextPlanner'; // Imports the prompt planner to verify character identity guidance reaches model context.
import { buildLorebookCatalog } from './entityCatalog'; // Exercises deterministic adoption and guardianship extraction from explicit source wording.

function assert(condition: unknown, message: string): asserts condition { // Defines a dependency-free assertion helper for the repository's compiled TypeScript test programs.
  if (!condition) throw new Error(`FAIL: ${message}`); // Stops immediately with the failed invariant when a regression is found.
} // Ends assert.

function equal<T>(actual: T, expected: T, message: string): void { // Compares deterministic IDs, counts, and values without an external test framework.
  if (actual !== expected) throw new Error(`FAIL: ${message}; expected=${String(expected)} actual=${String(actual)}`); // Includes expected and actual values in regression diagnostics.
} // Ends equal.

function ingestDuplicate(engine: RoleplayMemoryEngine, id: string, createdAt: number): void { // Adds one independently sourced copy of an identical public campaign statement.
  engine.ingest({
    id,
    sourceType: 'manual',
    kind: 'event',
    reviewStatus: 'accepted',
    access: { visibility: 'public' },
    segmentRecords: false,
    createdAt,
    text: 'The Dawnbreaker expedition was confirmed at the northern archive.',
  });
} // Ends ingestDuplicate.

function buildDuplicateContext(engine: RoleplayMemoryEngine) { // Builds a small deterministic prompt so duplicate provenance can be checked through the actual app-facing path.
  return engine.buildContext('Dawnbreaker expedition', {
    maxItems: 10,
    maxEpisodes: 0,
    includeEpisodes: false,
    includeTimelineContext: false,
    tokenBudget: 1200,
    session: false,
  });
} // Ends buildDuplicateContext.

const memoryEngine = new RoleplayMemoryEngine(); // Creates an isolated engine for revision-scoped context-cache tests.
ingestDuplicate(memoryEngine, 'source:archive-a', 100); // Adds the first source statement.
ingestDuplicate(memoryEngine, 'source:archive-b', 200); // Adds a second independent source with identical text.
ingestDuplicate(memoryEngine, 'source:archive-c', 300); // Adds a third independent source with identical text.
const firstDuplicateContext = buildDuplicateContext(memoryEngine); // Builds context and initializes the per-revision duplicate lookup cache.
equal(firstDuplicateContext.items.length, 1, 'exact duplicate sources share one context representative'); // Confirms deduplication affects display, not the source ledger.
equal(firstDuplicateContext.items[0].sourceRefs.length, 3, 'the context representative retains every independent source reference'); // Confirms provenance aggregation is lossless.

const publicConsolidation = memoryEngine.consolidate(); // Requests the public review result, which must remain detached from internal lookup data.
equal(publicConsolidation.exactClusters.length, 1, 'public consolidation reports one exact duplicate cluster'); // Confirms the public helper sees the cached exact duplicate group.
publicConsolidation.exactClusters[0].memberRecordIds.pop(); // Mutates the returned member list to verify it is not the internal cache's array.
publicConsolidation.exactClusters[0].sourceRefs.pop(); // Mutates the returned provenance list to verify the internal cache remains protected.
const afterPublicMutation = buildDuplicateContext(memoryEngine); // Rebuilds the same context using cached internal lookups after a caller mutation.
equal(afterPublicMutation.items[0].sourceRefs.length, 3, 'public consolidation mutation cannot corrupt cached prompt provenance'); // Confirms the cached cluster remains immutable to external callers.

ingestDuplicate(memoryEngine, 'source:archive-d', 400); // Mutates the source ledger and must invalidate the cached duplicate maps.
const afterInsert = buildDuplicateContext(memoryEngine); // Rebuilds context after an additional matching source is ingested.
equal(afterInsert.items[0].sourceRefs.length, 4, 'a new source rebuilds duplicate membership and provenance lookups'); // Confirms cache invalidation follows the engine ledger revision.
equal(memoryEngine.removeSource('source:archive-b').length, 1, 'source-scoped removal deletes only the selected duplicate member'); // Removes one original source through the normal lifecycle path.
const afterRemoval = buildDuplicateContext(memoryEngine); // Rebuilds context after source removal.
equal(afterRemoval.items[0].sourceRefs.length, 3, 'source removal rebuilds duplicate membership without losing unrelated provenance'); // Confirms the new lookup map reflects the surviving sources.
const restoredMemoryEngine = RoleplayMemoryEngine.fromJSON(memoryEngine.toJSON()); // Restores a fresh engine from the authoritative snapshot without serializing derived lookup maps.
const afterRestore = buildDuplicateContext(restoredMemoryEngine); // Builds context after the restore path has rebuilt its internal derived indexes.
equal(afterRestore.items[0].sourceRefs.length, 3, 'snapshot restoration reconstructs context duplicate lookups from source records'); // Confirms cache state is derived rather than persisted.

const episodeStore = new EpisodicMemoryStore(); // Creates an independent episodic ledger to verify bounded detached retrieval results.
for (let index = 0; index < 80; index++) { // Creates enough matching events that the result limit excludes most eligible candidates.
  episodeStore.record({
    id: `episode:archive:${index}`,
    kind: 'journey',
    title: `Dawnbreaker expedition archive event ${index}`,
    purpose: 'verify the northern expedition archive',
    occasion: index % 2 === 0 ? 'supply inventory' : 'witness review',
    participants: ['character:nadia'],
    startTime: 1_800_000_000_000 + index * 1000,
    status: 'completed',
    reviewStatus: index % 17 === 0 ? 'candidate' : 'accepted',
    access: { visibility: 'public' },
    confidence: 1,
    tags: ['Dawnbreaker', 'expedition', 'archive'],
    sourceRefs: [`source:${index}`],
    sourceMemoryIds: [`memory:${index}`],
    createdAt: 1_800_000_000_000 + index,
  });
}
const episodeOptions = { query: 'Dawnbreaker expedition archive', perspectiveCharacterIds: ['character:nadia'], strictKnowledge: true, limit: 7 }; // Applies the same accepted-event and NPC knowledge policy used by ordinary context assembly.
const firstEpisodeHits = episodeStore.search(episodeOptions); // Retrieves only the bounded top event results.
equal(firstEpisodeHits.length, 7, 'episode search respects its requested result limit'); // Confirms candidate scanning can exceed the number of returned objects.
assert(firstEpisodeHits.every(hit => hit.episode.reviewStatus === 'accepted'), 'strict episode retrieval excludes unreviewed candidate events'); // Confirms candidate events never enter the normal NPC prompt.
const firstEpisodeIds = firstEpisodeHits.map(hit => hit.episode.id); // Captures stable ordering before a caller mutates returned objects.
const firstEpisodeScores = firstEpisodeHits.map(hit => hit.score); // Captures exact relevance scores so query-preparation reuse cannot change ranking math.
const firstEpisodeFields = firstEpisodeHits.map(hit => hit.matchedFields.join('|')); // Captures ordered field diagnostics so query preparation preserves explainability.
firstEpisodeHits[0].episode.title = 'caller-mutated title'; // Mutates a detached event copy returned to the host.
firstEpisodeHits[0].episode.tags.push('caller-only-tag'); // Mutates a nested array in the detached result.
firstEpisodeHits[0].episode.sourceRefs.pop(); // Mutates provenance in the detached result.
firstEpisodeHits[0].matchedFields.push('caller-only-field'); // Mutates search diagnostics in the detached result.
const secondEpisodeHits = episodeStore.search(episodeOptions); // Repeats the query to verify internal event records were not exposed.
assert(secondEpisodeHits.every((hit, index) => hit.episode.id === firstEpisodeIds[index]), 'episode ordering remains deterministic after callers mutate prior results'); // Confirms returned result mutation cannot alter ranking state.
assert(secondEpisodeHits.every((hit, index) => hit.score === firstEpisodeScores[index]), 'query preparation reuse preserves exact episode relevance scores'); // Confirms the refactor does not change numeric ranking output.
assert(secondEpisodeHits.every((hit, index) => hit.matchedFields.join('|') === firstEpisodeFields[index]), 'query preparation reuse preserves ordered field diagnostics'); // Confirms explainable matched-field output remains byte-for-byte stable.
assert(secondEpisodeHits[0].episode.title !== 'caller-mutated title', 'episode records returned to callers are detached copies'); // Confirms the internal title remains unchanged.
assert(!secondEpisodeHits[0].episode.tags.includes('caller-only-tag'), 'nested episode tags are detached from internal storage'); // Confirms nested arrays are copied as well.
equal(secondEpisodeHits[0].episode.sourceRefs.length, 1, 'episode provenance remains intact after caller mutation'); // Confirms exact source references survive detached result handling.
assert(!secondEpisodeHits[0].matchedFields.includes('caller-only-field'), 'episode match diagnostics are detached from subsequent searches'); // Confirms mutable score explanations are not reused between searches.

const replacementStore = new EpisodicMemoryStore(); // Creates a separate ledger to verify normalized record fields follow replacement object identity.
replacementStore.record({
  id: 'episode:replaceable',
  kind: 'journey',
  title: 'Dawnbreaker expedition ledger review',
  purpose: 'inspect the northern archive ledger',
  occasion: 'expedition review',
  participants: ['character:nadia'],
  status: 'completed',
  reviewStatus: 'accepted',
  access: { visibility: 'public' },
  confidence: 1,
  tags: ['Dawnbreaker', 'expedition'],
  sourceRefs: ['source:original-event'],
  sourceMemoryIds: [],
  createdAt: 1_800_000_000_000,
}); // Inserts a source-backed event whose searchable text will be cached on first search.
assert(replacementStore.search({ query: 'Dawnbreaker expedition ledger', strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }).length === 1, 'initial episode fields are searchable before replacement'); // Populates the per-record normalized-field WeakMap.
replacementStore.record({
  id: 'episode:replaceable',
  kind: 'journey',
  title: 'Moonrise observatory archive',
  purpose: 'inspect the telescope control room',
  occasion: 'night-sky survey',
  participants: ['character:nadia'],
  status: 'completed',
  reviewStatus: 'accepted',
  access: { visibility: 'public' },
  confidence: 1,
  tags: ['Moonrise', 'observatory'],
  sourceRefs: ['source:updated-event'],
  sourceMemoryIds: [],
  createdAt: 1_800_000_000_100,
}); // Replaces the authoritative event object under the same stable episode ID with new title/purpose/tags.
assert(replacementStore.search({ query: 'Dawnbreaker expedition ledger', strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }).length === 0, 'replaced event text cannot reuse the old normalized-field cache'); // Confirms stale searchable text is not retained across record replacement.
const refreshedEpisodeHit = replacementStore.search({ query: 'Moonrise observatory archive', strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] });
equal(refreshedEpisodeHit.length, 1, 'replacement event fields are normalized and indexed on first access'); // Confirms the new object receives its own fresh cache entry.
equal(refreshedEpisodeHit[0].episode.title, 'Moonrise observatory archive', 'replacement search returns the latest episode contents'); // Confirms the host receives the current stored record.

const namePlan = planContext(new LorebookSearch(), {
  maxContextTokens: 4096,
  maxOutputTokens: 512,
  loreShare: 0.8,
  query: 'CEO is joining the board meeting',
  messages: [],
  characters: [{ id: 'character:dan', name: 'Dan', role: 'CEO and Founder', description: 'A founder who grew up in a rural village.' }],
}); // Builds a small prompt profile with a canonical personal name and role/title descriptors.
equal(namePlan.characters.length, 1, 'the active character profile is selected for the named protagonist'); // Confirms the direct query selects Dan's profile.
assert(namePlan.characters[0].rendered.includes('Name: Dan'), 'character profile preserves Dan as the canonical name'); // Confirms the actual rendered prompt contains the personal name.
assert(namePlan.characters[0].rendered.includes('canonical personal name and the default way to refer to or address them'), 'profile prompt explicitly prioritizes the canonical name for ordinary reference and address'); // Prevents the role/title from silently becoming the character's default name.
assert(namePlan.characters[0].rendered.includes('do not use it as a repetitive stock vocative'), 'profile prompt discourages repetitive title-based greetings'); // Targets repeated forms such as opening every line with CEO or Hero.

const familyAddressPlan = planContext(new LorebookSearch(), {
  maxContextTokens: 4096,
  maxOutputTokens: 512,
  loreShare: 0.8,
  query: 'Abang Dhanendra is helping with the toy train',
  messages: [],
  catalog: {
    characters: [{
      id: 'character:dhanendra',
      name: 'Dhanendra',
      aliases: ['Abang'],
      age: '7',
      relationships: ['Dan and his wife agreed to call their first son Abang Dhanendra in daily family conversation.'],
      addressing: ['Family: Abang Dhanendra; Javanese household staff: Mas Dhanendra.'],
      facts: [],
      source: 'synthetic fixture',
      confidence: 1,
    }],
    assets: [],
    warnings: [],
    stats: { characters: 1, assets: 0, bytes: 0, lines: 1 },
  },
}); // Models the family's established Indonesian address and a household speaker using a Javanese honorific.
equal(familyAddressPlan.characters.length, 1, 'Dhanendra profile activates from the established Abang Dhanendra address'); // Confirms the honorific-plus-name phrase can select the correct profile.
assert(familyAddressPlan.characters[0].rendered.includes('Name: Dhanendra'), 'Dhanendra remains the canonical personal name'); // Prevents Abang from being mistaken for the child's given name.
assert(!familyAddressPlan.characters[0].rendered.includes('Aliases: Abang'), 'standalone Abang is not rendered as a personal-name alias'); // Keeps the kinship term separate from identity.
assert(familyAddressPlan.characters[0].rendered.includes('Family: Abang Dhanendra; Javanese household staff: Mas Dhanendra.'), 'speaker-specific family and Javanese address conventions are preserved'); // Keeps the two legitimate alternatives distinct.
assert(familyAddressPlan.characters[0].rendered.includes('never stack them as "Mas Abang Dhanendra"'), 'synonymous Mas and Abang honorifics cannot be stacked'); // Directly guards against the user's reported error.
assert(familyAddressPlan.characters[0].rendered.includes('not personal names'), 'Indonesian kinship terms are explicitly classified as forms of address'); // Prevents a model from treating Abang as the first name.
 
const sceneOnlyAddressPlan = planContext(new LorebookSearch(), {
  maxContextTokens: 4096,
  maxOutputTokens: 512,
  loreShare: 0.8,
  query: 'Mas Abang Dhanendra, please wait by the kitchen.',
  messages: [],
  characters: [{ id: 'character:dhanendra', name: 'Dhanendra' }],
}); // Ensures a current scene that uses the conflicting honorifics activates the correction even when stored profile metadata has no address field.
assert(sceneOnlyAddressPlan.characters[0].rendered.includes('never use both "Mas" and "Abang" to address this same person in one sentence'), 'current scene wording activates the Indonesian no-stacking rule without dedicated profile metadata'); // Prevents the fix from depending on a manually populated addressing field.

const blendedFamilyPlan = planContext(new LorebookSearch(), {
  maxContextTokens: 8192,
  maxOutputTokens: 512,
  loreShare: 0.8,
  query: 'Arkan is speaking with Vanya at the wedding while Dhanu and Nadia are nearby.',
  messages: [],
  characters: [
    {
      id: 'character:arkan',
      name: 'Arkan',
      age: 4,
      relationships: ['Vanya is Nadia’s cousin on Nadia’s father’s side.'],
      relationshipFacts: [
        {
          relatedCharacterId: 'character:vanya',
          relatedCharacterName: 'Vanya',
          relationship: 'biological mother',
          biological: true,
          knownByCharacterIds: ['character:arkan', 'character:vanya', 'character:dhanu', 'character:nadia'],
          details: 'Arkan has been told repeatedly and understands that Vanya is his biological mother.',
        },
        {
          relatedCharacterId: 'character:dhanu',
          relatedCharacterName: 'Dhanu',
          relationship: 'biological father',
          biological: true,
          coResident: true,
          knownByCharacterIds: ['character:arkan', 'character:dhanu', 'character:nadia'],
        },
        {
          relatedCharacterId: 'character:nadia',
          relatedCharacterName: 'Nadia',
          relationship: "stepmother (biological father's wife)",
          biological: false,
          coResident: true,
          knownByCharacterIds: ['character:arkan', 'character:dhanu', 'character:nadia'],
          details: 'Arkan loves Nadia and calls her Bunda as his mother in daily family life.',
        },
      ],
    },
    {
      id: 'character:vanya',
      name: 'Vanya',
      relationshipFacts: [{
        relatedCharacterId: 'character:arkan',
        relatedCharacterName: 'Arkan',
        relationship: 'biological son',
        biological: true,
        knownByCharacterIds: ['character:arkan', 'character:vanya', 'character:dhanu', 'character:nadia'],
      }],
    },
    { id: 'character:dhanu', name: 'Dhanu' },
    { id: 'character:nadia', name: 'Nadia' },
  ],
}); // Models a blended household where biological parentage, step-parent care, and a cousin link must not be conflated.
const arkanFamilyProfile = blendedFamilyPlan.characters.find(character => character.id === 'character:arkan');
assert(arkanFamilyProfile, 'Arkan profile is active in the wedding scene');
assert(arkanFamilyProfile.rendered.includes('DIRECT MATERNAL ADDRESS: When Arkan speaks directly to Vanya'), 'Arkan receives a direct biological-mother address rule for Vanya');
assert(arkanFamilyProfile.rendered.includes('Never call this person "Tante" or "Aunty"'), 'the biological mother cannot be downgraded to an aunt/courtesy title');
assert(arkanFamilyProfile.rendered.includes('STEP-PARENT BOND: Nadia is an established step-parent/household parent of Arkan'), 'Nadia remains an emotionally meaningful non-biological stepmother');
assert(arkanFamilyProfile.rendered.includes('calls her Bunda'), 'the established Bunda address is preserved as a family bond');
assert(arkanFamilyProfile.rendered.includes('A cousin relationship to another parent does not override'), 'Vanya’s cousin relationship to Nadia cannot override Vanya’s motherhood');

const familySource = `1. KARAKTER
* Dhanu
- Dhanu adalah ayah kandung Arkan.
* Nadia
- Istri Dhanu.
* Vanya
- Vanya adalah ibu kandung Arkan.
* Arkan
- Anak kandung Dhanu.
- Arkan sudah diberi tahu dan memahami bahwa Vanya adalah ibu kandungnya.
2. TEMPAT
`;
const familyCatalog = buildLorebookCatalog(familySource);
const parsedArkan = familyCatalog.characters.find(character => character.name === 'Arkan');
assert(parsedArkan, 'the family parser retains Arkan as a canonical character');
assert(parsedArkan.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Vanya' && fact.biological && /biological mother/i.test(fact.relationship)), 'explicit biological motherhood is retained');
assert(parsedArkan.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Dhanu' && fact.biological && /biological father/i.test(fact.relationship)), 'explicit biological fatherhood is retained');
assert(parsedArkan.relationshipFacts?.find(fact => fact.relatedCharacterName === 'Vanya')?.knownByCharacterIds?.includes(parsedArkan.id), 'explicit child awareness grants Arkan knowledge of his biological mother');

const adoptionSource = `1. KARAKTER
* Maya
- Maya adalah ibu angkat Raka.
- Maya adalah wali hukum Raka.
* Raka
- Raka adalah anak angkat Maya.
- Raka sudah diberi tahu dan memahami bahwa Maya adalah ibu angkatnya.
* Bima
- Bima adalah ayah kandung Raka.
2. TEMPAT
`;
const adoptionCatalog = buildLorebookCatalog(adoptionSource);
const parsedRaka = adoptionCatalog.characters.find(character => character.name === 'Raka');
const parsedMaya = adoptionCatalog.characters.find(character => character.name === 'Maya');
assert(parsedRaka && parsedMaya, 'adoptive parent, child, and guardian identities are extracted');
const adoptiveFact = parsedRaka.relationshipFacts?.find(fact => fact.relatedCharacterName === 'Maya' && fact.parentStatus === 'adoptive');
assert(adoptiveFact && !adoptiveFact.biological && /adoptive mother/i.test(adoptiveFact.relationship), 'adoption creates a non-biological adoptive-mother fact');
assert(adoptiveFact?.knownByCharacterIds?.includes(parsedRaka.id), 'explicit adoption awareness is scoped to the child who knows');
assert(parsedRaka.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Maya' && fact.parentStatus === 'legal-guardian'), 'legal guardianship remains a separate typed relationship');
assert(parsedRaka.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Bima' && fact.biological), 'adoption does not erase separately recorded biological parentage');
assert(parsedMaya.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Raka' && fact.parentStatus === 'adoptive'), 'adoptive parent-child facts are mirrored onto the parent profile');
assert(parsedMaya.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Raka' && fact.parentStatus === 'legal-guardian'), 'guardian-to-ward facts are mirrored onto the guardian profile');

const adoptionPlan = planContext(new LorebookSearch(), {
  maxContextTokens: 8192,
  maxOutputTokens: 512,
  loreShare: 0.8,
  characterBudgetTokens: 1200,
  query: 'Raka is speaking with Maya.',
  messages: [],
  characters: [{ ...parsedRaka, canonicalId: parsedRaka.id }],
});
const adoptionProfile = adoptionPlan.characters.find(character => character.id === parsedRaka.id);
assert(adoptionProfile?.rendered.includes('ADOPTIVE PARENT BOND: Maya'), 'adoptive parent bond is explicitly rendered');
assert(adoptionProfile?.rendered.includes('ADOPTIVE MATERNAL ADDRESS:'), 'adoptive mother receives maternal address guidance without biological conflation');
assert(adoptionProfile?.rendered.includes('LEGAL GUARDIANSHIP: Maya'), 'legal guardian is rendered as a legal role, not parentage');

const sharedParentCatalog = buildLorebookCatalog(`1. KARAKTER
* Dhanu
- Dhanu had Arkan with Vanya outside marriage. Dhanu is the father and CEO.
* Vanya
- Vanya is Nadia's cousin.
* Arkan
- Arkan is a biological child of Dhanu and Vanya.
2. TEMPAT
`); // Ensures both "had a child with" and "child of X and Y" phrasings preserve both biological parents.
const sharedParentArkan = sharedParentCatalog.characters.find(character => character.name === 'Arkan');
assert(sharedParentArkan, 'shared-parent wording retains Arkan as a canonical character');
assert(sharedParentArkan.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Dhanu' && fact.biological), 'shared-parent wording retains Dhanu as Arkan’s biological parent: ' + JSON.stringify({characters: sharedParentCatalog.characters.map(character => ({id: character.id, name: character.name})), facts: sharedParentArkan.relationshipFacts}));
assert(sharedParentArkan.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Vanya' && fact.biological), 'shared-parent wording retains Vanya as Arkan’s biological parent');

const linkStore = new EpisodicMemoryStore(); // Creates a separate event ledger to verify source-memory reverse links across multiple episodes.
for (const id of ['episode:linked-a', 'episode:linked-b']) linkStore.record({
  id,
  kind: 'visit',
  title: id,
  participants: [],
  status: 'completed',
  reviewStatus: 'accepted',
  sourceMemoryIds: ['memory:shared', 'memory:keep'],
  sourceRefs: [],
  createdAt: 1,
}); // Creates two independent events that both reference the same source memory and one unrelated memory.
linkStore.record({
  id: 'episode:unrelated',
  kind: 'visit',
  title: 'Unrelated episode',
  participants: [],
  status: 'completed',
  reviewStatus: 'accepted',
  sourceMemoryIds: ['memory:other'],
  sourceRefs: [],
  createdAt: 2,
}); // Creates an event that must not be visited by targeted source cleanup.
const detachedEpisodes = linkStore.detachMemories(['memory:shared']); // Removes one shared source link through the reverse episode lookup.
equal(detachedEpisodes.length, 2, 'source-memory reverse lookup visits every affected episode'); // Confirms both referencing events are updated.
assert(detachedEpisodes.includes('episode:linked-a') && detachedEpisodes.includes('episode:linked-b'), 'source-memory reverse lookup returns both affected event IDs'); // Confirms no linked event is missed.
equal(linkStore.get('episode:linked-a')?.sourceMemoryIds.join('|'), 'memory:keep', 'unremoved episode links remain intact after targeted detach'); // Confirms unaffected memory links survive.
equal(linkStore.get('episode:unrelated')?.sourceMemoryIds[0], 'memory:other', 'unrelated episode links remain untouched'); // Confirms cleanup does not alter events outside the reverse lookup.
const restoredLinkStore = EpisodicMemoryStore.fromJSON(linkStore.toJSON()); // Rebuilds the derived reverse lookup from authoritative episode records.
equal(restoredLinkStore.detachMemories(['memory:keep']).length, 2, 'episode reverse lookup is rebuilt after snapshot restoration'); // Confirms persisted records reconstruct the reverse map correctly.

console.log('All context consolidation cache and detached episode retrieval tests passed.'); // Reports successful execution of both context-assembly lifecycle regressions.
