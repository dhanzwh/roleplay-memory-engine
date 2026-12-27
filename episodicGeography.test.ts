import { createCoreGeographyRegistry, GeographicIdentityRegistry } from './geographicIdentity'; // Imports the exact country registry and its seed data for geographic identity tests.
import { EpisodicMemoryStore } from './episodicMemory'; // Imports the event ledger that must preserve separate visits to one place.
import { RoleplayMemoryEngine, LegacyMemoryEngineSnapshot } from './roleplayMemoryEngine'; // Imports the integrated facade and the legacy-save type for migration tests.

function assert(ok: unknown, message: string): asserts ok { // Defines a small assertion helper so the suite runs without an external testing framework.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops on the first failed expectation and reports the exact invariant.
} // Ends assert.

function equal<T>(actual: T, expected: T, message: string): void { // Defines a strict equality helper for IDs, result counts, and validation status.
  if (actual !== expected) throw new Error(`FAIL: ${message}; expected=${String(expected)} actual=${String(actual)}`); // Prints both values so an integration agent can diagnose the mismatch.
} // Ends equal.

function throws(action: () => unknown, message: string): void { // Defines an assertion helper for validation paths that must reject inconsistent data.
  let didThrow = false; // Tracks whether the tested operation rejected the invalid input.
  try { action(); } catch { didThrow = true; } // Executes the operation and catches only the expected validation failure.
  assert(didThrow, message); // Fails when the invalid operation unexpectedly succeeds.
} // Ends throws.

const geography = createCoreGeographyRegistry(); // Creates an offline registry of ISO country identities plus Indonesia and the user's supplied Bali venue.
assert(geography.listCountries().length >= 249, 'the offline geography registry contains all ISO alpha-2 country/territory identities'); // Confirms unexpected country substitutions can be detected beyond Sweden and Switzerland.
equal(geography.resolveCountryMention('Sweden').countryId, 'country:SE', 'Sweden resolves to the Sweden country ID'); // Proves the canonical Sweden name maps to its own stable identity.
equal(geography.resolveCountryMention('Swedish').countryId, 'country:SE', 'Swedish resolves through its explicit demonym alias'); // Proves the Swedish demonym does not become a separate or ambiguous country.
equal(geography.resolveCountryMention('Switzerland').countryId, 'country:CH', 'Switzerland resolves to the Switzerland country ID'); // Proves the canonical Switzerland name maps to a different stable identity.
equal(geography.resolveCountryMention('Swiss').countryId, 'country:CH', 'Swiss resolves only to Switzerland'); // Proves Swiss is a Switzerland alias and never a synonym for Sweden.
equal(geography.resolveCountryMention('Swedn').status, 'unresolved', 'misspelled country names are not fuzzy-resolved'); // Confirms an approximate spelling cannot silently select a country.

const swedenMismatch = geography.validateGeneratedText('You and Nadia visited Switzerland for your snowy escape.', ['country:SE']); // Simulates the exact Sweden-to-Switzerland substitution described by the user.
assert(!swedenMismatch.valid, 'Switzerland is rejected when the current source-backed trip country is Sweden'); // Confirms the geographic hard check catches the wrong country before display.
equal(swedenMismatch.mismatches[0]?.countryId, 'country:CH', 'the geographic mismatch identifies Switzerland by canonical ID'); // Confirms the correction is tied to a stable country identity, not a string heuristic.
const swedenCorrect = geography.validateGeneratedText('You and Nadia visited Sweden for your snowy escape.', ['country:SE']); // Checks the correct country wording for the active trip.
assert(swedenCorrect.valid, 'Sweden is accepted when Sweden is the active country lock'); // Confirms a correct country mention passes the output validator.
const comparisonAllowed = geography.validateGeneratedText('You visited Sweden, while Switzerland is a different country.', ['country:SE'], ['country:CH']); // Simulates an explicitly requested comparison where both countries may be mentioned.
assert(comparisonAllowed.valid, 'an explicitly allowed comparison country is not treated as a substitution'); // Prevents the output guard from blocking a user-requested comparison.

const engine = new RoleplayMemoryEngine({ geography }); // Creates the integrated memory engine with the tested canonical geography registry.
const placeId = 'location:venue:uluwatu-sixth-sense-villa'; // Reuses one stable venue ID for two different visits to the same place.
const honeymoon = engine.recordEpisode({ id: 'episode:visit:ulu-honeymoon', kind: 'visit', title: 'Dhanu and Nadia honeymoon visit to Uluwatu Sixth Sense Villa', placeId, placeName: 'Uluwatu Sixth Sense Villa', countryId: 'country:ID', purpose: 'honeymoon', occasion: 'honeymoon trip', participants: ['character:dhanu', 'character:nadia'], timeLabel: 'during their honeymoon', status: 'completed', reviewStatus: 'accepted', access: { visibility: 'public' }, confidence: 1, sourceRefs: ['lorebook:honeymoon-trip'], createdAt: 100, storyTime: 100 }); // Records the first completed visit as its own accepted episode.
const birthday = engine.recordEpisode({ id: 'episode:visit:ulu-first-son-sixth-birthday', kind: 'visit', title: 'First son sixth birthday party at Uluwatu Sixth Sense Villa', placeId, placeName: 'Uluwatu Sixth Sense Villa', countryId: 'country:ID', purpose: 'family birthday celebration', occasion: 'first son sixth birthday party', participants: ['character:dhanu', 'character:nadia'], timeLabel: 'when their first son turned six', status: 'completed', reviewStatus: 'accepted', access: { visibility: 'public' }, confidence: 1, sourceRefs: ['lorebook:first-son-sixth-birthday'], createdAt: 200, storyTime: 200 }); // Records the second completed visit with its own purpose, occasion, timeline, and event ID.
equal(honeymoon.placeId, birthday.placeId, 'both visits share the exact same canonical place ID'); // Confirms place identity is shared rather than duplicated for every visit.
assert(honeymoon.id !== birthday.id, 'different visits have different event IDs even when they share a place'); // Confirms event identity is independent from venue identity.
equal(engine.findVisits(placeId).length, 2, 'the same venue returns two separate visit events'); // Confirms location search never collapses repeated trips into one event.

const honeymoonSearch = engine.episodes.search({ query: 'honeymoon Uluwatu Sixth Sense Villa' }); // Searches by the first visit's occasion and the shared venue name.
equal(honeymoonSearch[0]?.episode.id, 'episode:visit:ulu-honeymoon', 'the honeymoon query ranks the honeymoon visit first'); // Confirms event-purpose metadata distinguishes visits to the same place.
const birthdaySearch = engine.episodes.search({ query: 'first son sixth birthday Uluwatu' }); // Searches by the second visit's unique occasion and shared venue.
equal(birthdaySearch[0]?.episode.id, 'episode:visit:ulu-first-son-sixth-birthday', 'the birthday query ranks the sixth-birthday visit first'); // Confirms birthday retrieval selects the correct occurrence.

const attached = engine.ingest({ id: 'chat:honeymoon-memory', sourceType: 'manual', text: 'Dhanu and Nadia stayed at Uluwatu Sixth Sense Villa during their honeymoon.', kind: 'event', segmentRecords: false, createdAt: 300, reviewStatus: 'accepted', access: { visibility: 'public' }, episodeId: honeymoon.id }); // Ingests source-backed text and explicitly links it to the honeymoon episode.
assert(engine.episodes.get(honeymoon.id)?.sourceMemoryIds.includes(attached.records[0].id), 'memory ingestion links its source segment to the exact episode ID'); // Confirms source memories attach to one specific trip rather than merely to a venue.
equal(attached.records[0].episodeId, honeymoon.id, 'the source memory itself retains its episodic event ID'); // Confirms the memory-to-event link survives in the authoritative record.

const context = engine.buildContext('honeymoon Uluwatu Sixth Sense Villa', { maxItems: 10, maxEpisodes: 5, tokenBudget: 4096 }); // Builds prompt-ready context using the integrated event store and shared token budget.
assert(context.episodeItems.some(item => item.id === honeymoon.id), 'the honeymoon episode is included in the matching roleplay context'); // Confirms the event-specific memory can reach the roleplay prompt.
assert(context.episodeItems.every(item => item.id !== birthday.id), 'the unrelated birthday event is not selected for a honeymoon-only query'); // Confirms event-purpose ranking avoids substituting another visit to the same place.
equal(context.countryLockIds[0], 'country:ID', 'retrieved Bali visit context carries the canonical Indonesia country lock'); // Confirms the place and country hierarchy reaches the generation context.
assert(context.memoryBlock.includes('GEOGRAPHIC IDENTITY LOCK'), 'the prompt block includes the geographic lock when event context has a country'); // Confirms the host gets a direct prompt grounding instruction.
const baliOverviewContext = engine.buildContext('What happened during our visits in Bali?', { maxEpisodes: 10, tokenBudget: 4096 }); // Queries the registered parent region rather than naming the villa directly.
assert(baliOverviewContext.episodeItems.some(item => item.id === honeymoon.id) && baliOverviewContext.episodeItems.some(item => item.id === birthday.id), 'a Bali region query retrieves separate events stored under its registered child villa'); // Confirms parent-region expansion does not collapse two event identities.
assert(baliOverviewContext.episodeItems.every(item => item.countryId === 'country:ID'), 'a Bali overview locks the event context to Indonesia'); // Confirms the parent region's country propagates into the geographic context.

const swedenLocation = geography.registerLocation({ id: 'location:city:stockholm', kind: 'city', canonicalName: 'Stockholm', countryId: 'country:SE', aliases: [], source: 'test fixture' }); // Registers Stockholm under Sweden to test a separate snowy-trip memory.
assert(swedenLocation.countryId === 'country:SE', 'the Stockholm fixture belongs to Sweden'); // Confirms the location registry stores a canonical country relationship.
const swissLocation = geography.registerLocation({ id: 'location:city:zurich', kind: 'city', canonicalName: 'Zurich', countryId: 'country:CH', aliases: [], source: 'test fixture' }); // Registers Zurich under Switzerland to create a competing but geographically distinct trip.
engine.recordEpisode({ id: 'episode:journey:sweden-snow-escape', kind: 'journey', title: 'Dhanu and Nadia snowy escape in Sweden', placeId: swedenLocation.id, placeName: 'Stockholm', countryId: 'country:SE', purpose: 'snowy escape trip', participants: ['character:dhanu', 'character:nadia'], timeLabel: 'winter holiday in Sweden', status: 'completed', reviewStatus: 'accepted', access: { visibility: 'public' }, confidence: 1, sourceRefs: ['lorebook:sweden-snowy-escape'], createdAt: 400 }); // Records the explicitly described Sweden trip as a separate completed journey.
engine.recordEpisode({ id: 'episode:journey:switzerland-control', kind: 'journey', title: 'A different snowy escape in Switzerland', placeId: swissLocation.id, placeName: 'Zurich', countryId: 'country:CH', purpose: 'snowy escape trip', participants: ['character:dhanu', 'character:nadia'], timeLabel: 'winter holiday in Switzerland', status: 'completed', reviewStatus: 'accepted', access: { visibility: 'public' }, confidence: 1, sourceRefs: ['test:switzerland-control'], createdAt: 500 }); // Adds a near-identical travel event in Switzerland to prove country identity overrides generic snowy-trip wording.
const swissSourceMemory = engine.ingest({ id: 'lorebook:switzerland-trip-memory', sourceType: 'immutable-lorebook', title: 'Switzerland snowy escape with Nadia', text: 'Dhanu and Nadia visited Switzerland for a snowy escape together.', kind: 'event', segmentRecords: false, createdAt: 550, reviewStatus: 'accepted', access: { visibility: 'public' } }).records[0]; // Adds a normal BM25-indexed Switzerland memory to test that lexical retrieval cannot bypass the later geographic filter.
assert(engine.search('Sweden snowy escape with Nadia').some(hit => hit.memory.id === swissSourceMemory.id), 'the lexical retriever can find a similar Switzerland memory before geographic filtering'); // Proves the negative test is a real near-match candidate rather than an irrelevant memory that BM25 never returned.
const swedenContext = engine.buildContext('Sweden snowy escape with Nadia', { maxEpisodes: 5, tokenBudget: 4096 }); // Builds a country-constrained context for the snowy trip query.
assert(!swedenContext.items.some(item => item.id === swissSourceMemory.id), 'a Switzerland source-memory hit is excluded from the Sweden prompt after lexical retrieval'); // Confirms the hard geographic gate also filters ordinary BM25 memory results, not only episodic events.
assert(swedenContext.episodeItems.some(item => item.id === 'episode:journey:sweden-snow-escape'), 'the Sweden query retrieves the Sweden trip event'); // Confirms exact country-name matching retrieves the correct trip.
assert(swedenContext.episodeItems.every(item => item.countryId === 'country:SE'), 'a Sweden query excludes episodes belonging to Switzerland'); // Confirms the country filter runs before event ranking.
assert(swedenContext.geographicGuard.includes('Sweden') && swedenContext.geographicGuard.includes('Switzerland'), 'the geographic guard explicitly distinguishes Sweden from Switzerland'); // Confirms prompt grounding names the correct country and a common mistaken substitute.
assert(swedenContext.geographicGuard.length < 500, 'the country lock remains compact instead of listing every seeded country'); // Prevents the 249-country registry from wasting prompt tokens on unrelated country names.
const stockholmContext = engine.buildContext('Stockholm snowy escape with Nadia', { maxEpisodes: 5, tokenBudget: 4096 }); // Checks that an exact city mention can establish its registered country even when the country name is omitted.
assert(stockholmContext.episodeItems.every(item => item.countryId === 'country:SE'), 'a Stockholm query retrieves Sweden events without mixing another country with similar trip wording'); // Confirms location-to-country hierarchy provides the same hard filter as an explicit country name.
assert(stockholmContext.countryLockIds.includes('country:SE'), 'an exact registered location contributes its canonical country lock'); // Confirms a city or venue mention can ground the destination when the country name is absent.
const inferredCountryEpisode = engine.recordEpisode({ id: 'episode:journey:inferred-sweden-country', kind: 'journey', title: 'A Stockholm winter visit', placeId: swedenLocation.id, placeName: 'Stockholm', status: 'completed', reviewStatus: 'accepted', access: { visibility: 'public' }, createdAt: 575 }); // Records an event with a trusted location ID but no country ID to test safe parent-country inference.
equal(inferredCountryEpisode.countryId, 'country:SE', 'a registered Stockholm location supplies Sweden as the episode country'); // Confirms country inference comes only from the registered exact location identity.

const rejectedText = engine.validateGeneratedGeography('You and Nadia took your snowy escape in the Swiss Alps.', swedenContext.countryLockIds); // Validates an incorrect generated sentence using the country IDs returned by the context planner.
assert(!rejectedText.valid && rejectedText.mismatches.some(item => item.countryId === 'country:CH'), 'the integrated output guard catches Swiss as Switzerland'); // Confirms the demonym is checked just like the canonical country name.

const saved = engine.toJSON(); // Captures source memories, episodes, and geographic identities in the v3.8 campaign snapshot.
equal(saved.version, 3, 'v3.9 uses the expanded campaign snapshot schema for voice and causal sidecars'); // Confirms the new snapshot version records its additional sidecar stores.
const restored = RoleplayMemoryEngine.fromJSON(saved); // Restores all source memories, episodes, and geography through their validation-aware loaders.
equal(restored.findVisits(placeId).length, 2, 'snapshot restoration preserves both visits to the same venue'); // Confirms persistence never collapses same-place event identities.
assert(restored.episodes.get(honeymoon.id)?.sourceMemoryIds.includes(attached.records[0].id), 'snapshot restoration preserves source-memory links to episodes'); // Confirms the link between chat memory and its visit survives campaign reload.
equal(restored.geography.resolveCountryMention('Swiss').countryId, 'country:CH', 'snapshot restoration preserves the Swiss-to-Switzerland alias'); // Confirms geographic identities and aliases survive JSON persistence.

const legacySnapshot: LegacyMemoryEngineSnapshot = { version: 1, revision: saved.revision, records: saved.records, indexManifest: saved.indexManifest }; // Constructs a v3.7-shaped save to verify backward-compatible loading.
const migrated = RoleplayMemoryEngine.fromJSON(legacySnapshot); // Loads an old campaign save and supplies an empty episodic store plus default geography.
equal(migrated.size, saved.records.length, 'legacy v3.7 restoration preserves every source memory'); // Confirms upgrading the save does not lose the original memory ledger.
equal(migrated.episodes.size, 0, 'legacy v3.7 restoration starts with an empty episodic sidecar'); // Confirms older saves migrate safely without inventing historical event structures.

const storeSnapshot = EpisodicMemoryStore.fromJSON(engine.episodes.toJSON()); // Independently round-trips the episodic store for low-level persistence verification.
equal(storeSnapshot.findVisits(placeId).length, 2, 'the episodic store snapshot independently retains distinct repeated visits'); // Confirms the sidecar itself remains lossless outside the main engine facade.

console.log('Episodic memory and geographic identity regression tests passed'); // Prints a clear success marker for standalone command-line test execution.


throws(() => engine.recordEpisode({ id: 'episode:invalid-country', kind: 'visit', title: 'Invalid country assignment', placeId: placeId, placeName: 'Uluwatu Sixth Sense Villa', countryId: 'country:CH', status: 'completed', reviewStatus: 'accepted' }), 'a Bali venue cannot be registered as a Switzerland visit'); // Confirms location-country mismatches are rejected before entering episodic memory.
const candidateSource = engine.ingest({ id: 'lorebook:two-ulu-occasions', sourceType: 'immutable-lorebook', text: "Dhanu and Nadia returned to Uluwatu Sixth Sense Villa first for their honeymoon and later for their first son's sixth birthday party.", kind: 'event', segmentRecords: false, createdAt: 600, reviewStatus: 'accepted', access: { visibility: 'public' } }).records[0]; // Imports one source passage that mentions two different occasions at the same registered place.
const discovered = engine.discoverEpisodeCandidates(); // Runs the lightweight event-candidate extractor over accepted lorebook and manual memories.
const discoveredForSource = discovered.filter(item => item.sourceMemoryIds.includes(candidateSource.id)); // Selects only event suggestions derived from the test passage.
equal(discoveredForSource.length, 2, 'one source sentence with honeymoon and sixth-birthday cues creates two separate event candidates'); // Confirms event-specific cues split two visits instead of storing one generic venue memory.
assert(new Set(discoveredForSource.map(item => item.id)).size === 2, 'automatically discovered occasions receive different stable event IDs'); // Confirms deterministic candidate identity includes the occasion cue as well as source and place.
assert(discoveredForSource.every(item => item.placeId === placeId), 'both automatically discovered events retain the same canonical venue identity'); // Confirms the place is shared while the event identities stay distinct.
assert(discoveredForSource.every(item => item.reviewStatus === 'candidate' && item.status === 'unknown'), 'automatic extraction never silently approves or completes an event'); // Requires human or trusted app review before a candidate becomes canon.
assert(discoveredForSource.some(item => item.evidenceText?.includes('honeymoon')) && discoveredForSource.some(item => item.evidenceText?.includes('sixth birthday')), 'each automatic event candidate preserves its exact source excerpt'); // Confirms the event parser retains sentence evidence instead of generating unsupported summaries.
const repeatedDiscovery = engine.discoverEpisodeCandidates(); // Repeats discovery to test stable IDs and idempotent candidate upserts.
equal(repeatedDiscovery.filter(item => item.sourceMemoryIds.includes(candidateSource.id)).length, 2, 'repeated discovery updates the same candidates instead of creating duplicates'); // Confirms incremental scans do not multiply the event ledger.

const sameTextFirstVisit = engine.ingest({ id: 'chat:same-note-honeymoon', sourceType: 'manual', text: 'We visited Uluwatu Sixth Sense Villa.', kind: 'event', segmentRecords: false, createdAt: 700, reviewStatus: 'accepted', access: { visibility: 'public' }, episodeId: honeymoon.id }).records[0]; // Stores a generic note explicitly linked to the honeymoon visit.
const sameTextSecondVisit = engine.ingest({ id: 'chat:same-note-birthday', sourceType: 'manual', text: 'We visited Uluwatu Sixth Sense Villa.', kind: 'event', segmentRecords: false, createdAt: 700, reviewStatus: 'accepted', access: { visibility: 'public' }, episodeId: birthday.id }).records[0]; // Stores identical wording but links it to the separate birthday visit.
assert(sameTextFirstVisit.episodeId !== sameTextSecondVisit.episodeId, 'identical memory wording keeps separate episode links'); // Confirms each note remains attached to its own visit.
assert(!engine.consolidate().exactClusters.some(cluster => cluster.memberRecordIds.includes(sameTextFirstVisit.id) && cluster.memberRecordIds.includes(sameTextSecondVisit.id)), 'exact duplicate consolidation never merges source notes from different episodes'); // Confirms the new episodeId identity boundary protects repeated visits during display consolidation.

const privateEpisode = engine.recordEpisode({ id: 'episode:private-conversation', kind: 'conversation', title: 'Private discussion in the penthouse', participants: ['character:dhanu'], status: 'completed', reviewStatus: 'accepted', access: { visibility: 'private', knownBy: ['character:dhanu'] }, confidence: 1, sourceRefs: ['test:private-episode'], createdAt: 800 }); // Adds a private event known only to Dhanu for strict NPC privacy checks.
assert(!engine.episodes.search({ query: 'private discussion penthouse', strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }).some(hit => hit.episode.id === privateEpisode.id), 'private episodes remain hidden from NPCs without an explicit knowledge grant'); // Confirms episode retrieval cannot leak another character's private memory.
assert(engine.episodes.search({ query: 'private discussion penthouse', strictKnowledge: true, perspectiveCharacterIds: ['character:dhanu'] }).some(hit => hit.episode.id === privateEpisode.id), 'the explicitly authorized character can retrieve the private episode'); // Confirms strict privacy still allows the character who knows the event.
