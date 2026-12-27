import { LorebookSearch } from './lorebookSearch'; // Imports the existing search engine so tests can verify shared-index integration with the context planner.
import { planContext } from './contextPlanner'; // Imports the actual prompt context planner to test the accepted-memory-only lifecycle gate.
import { buildMemoryAwareness, classifyMemoryKind, consolidateMemories, createMemoryRecords, scoreMemoryImportance } from './memoryIntelligence'; // Imports deterministic classification, ingestion, consolidation, and importance functions.
import { IncrementalMemoryIndex } from './incrementalMemoryIndex'; // Imports the incremental index wrapper used by the roleplay memory engine.
import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Imports the application-facing memory facade under test.
import { EntityIdentityRegistry } from './entityResolution'; // Imports curated identity resolution so awareness can distinguish an explicit alias from an inferred family term.

function assert(ok: unknown, message: string): asserts ok { // Defines a small standalone assertion helper so the suite needs no testing framework or external dependency.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops immediately with the failed expectation when a regression is found.
} // Ends assert.

function equal<T>(actual: T, expected: T, message: string): void { // Defines a strict equality helper for deterministic IDs, counts, and status values.
  if (actual !== expected) throw new Error(`FAIL: ${message}; expected=${String(expected)} actual=${String(actual)}`); // Reports both values to make failures easy for an integration agent to diagnose.
} // Ends equal.

const roleplayTurn = '*aku sarapan dan minum kopi.* "Bunda, Abang Dhanendra mau ikut bareng papi sekalian gak ke sekolahnya? Kan searah biar sekalian berangkat."'; // Defines the exact mixed action/dialogue message format used by the roleplay app.
const parsedTurn = createMemoryRecords({ id: 'message:morning', sourceType: 'user-turn', text: roleplayTurn, speakerId: 'character:dhanu', presentCharacterIds: ['character:nadia'], entityIds: ['character:dhanu'], createdAt: 1_800_000_000_000, access: { visibility: 'private', knownBy: ['character:dhanu'] } }); // Parses the turn with explicit speaker and private-memory metadata while leaving the original string untouched.
assert(parsedTurn.records.length === 2, 'mixed action and dialogue produce two independent records'); // Confirms action and dialogue are stored separately rather than collapsed into one generic memory.
equal(parsedTurn.records[0].segmentKind, 'action', 'first source segment remains an action'); // Confirms asterisk-wrapped roleplay text is classified as an action segment.
equal(parsedTurn.records[0].kind, 'action', 'completed action markup is not converted into a future plan'); // Confirms the action segment does not inherit plan language from the separate dialogue segment.
equal(parsedTurn.records[1].kind, 'plan', 'dialogue containing future-intention language is classified as a plan candidate'); // Confirms words such as "mau" create an intention candidate rather than a completed event.
equal(parsedTurn.records[0].sourceText, roleplayTurn, 'every segment retains the exact full original source message'); // Confirms segment extraction never rewrites the original user message.
equal(parsedTurn.records[1].speakerId, 'character:dhanu', 'speaker attribution uses only the explicit speaker ID'); // Confirms the host-supplied speaker ID is propagated without guessing another speaker.
assert(!parsedTurn.awareness.recognizedEntityIds.includes('character:dhanu'), 'entity links on a memory are not automatically treated as a character recognition grant'); // Confirms entity association and character recognition remain separate metadata.
assert(parsedTurn.awareness.warnings.some(warning => warning.includes('audience')), 'unknown audience is explicitly reported'); // Confirms a named or mentioned NPC is not assumed to have heard dialogue.
assert(parsedTurn.awareness.presentCharacterIds.includes('character:nadia') && !parsedTurn.awareness.audienceIds.includes('character:nadia'), 'scene presence does not automatically become dialogue audience or knowledge'); // Confirms a character can be present without being granted information from the line.
assert(parsedTurn.awareness.warnings.some(warning => warning.includes('intention')), 'future intentions receive a no-auto-completion warning'); // Confirms a planned trip or action cannot automatically change current world state.
assert(parsedTurn.awareness.originalText === roleplayTurn, 'awareness frame preserves the exact original user turn'); // Confirms the model-facing original text remains byte-for-byte the same JavaScript string.
const identityRegistry = new EntityIdentityRegistry(); // Creates a tiny curated identity registry for deterministic mention-awareness tests.
identityRegistry.register({ id: 'character:satria-dirgantara', canonicalName: 'Satria Dirgantara', kind: 'person', aliases: [{ value: 'Mas Satria', kind: 'nickname', source: 'canon:address-example' }], source: 'canon:satria', confidence: 1 }); // Registers Mas Satria as an explicit alias without turning Papah or other honorifics into global identities.
const aliasAwareness = buildMemoryAwareness({ text: 'Mas Satria, dokumennya sudah siap. Papah belum datang.', entityRegistry: identityRegistry }); // Detects curated names from the turn while leaving speaker, addressee, and audience attribution unknown.
equal(aliasAwareness.mentionedEntities.length, 1, 'awareness detects only the explicitly registered entity alias'); // Confirms generic unregistered address words are not treated as entity aliases.
equal(aliasAwareness.mentionedEntities[0].resolution.entityId, 'character:satria-dirgantara', 'explicit Mas Satria alias resolves to Satria'); // Confirms exact alias matching uses the existing canonical identity registry.
assert(!aliasAwareness.recognizedEntityIds.includes('character:satria-dirgantara'), 'mention detection does not automatically claim that an NPC recognizes the person'); // Keeps name mention separate from character knowledge and recognition.
identityRegistry.register({ id: 'character:alex-one', canonicalName: 'Alex One', kind: 'person', aliases: [{ value: 'Alex', kind: 'nickname', source: 'canon:alex-one' }], source: 'canon:alex-one', confidence: 1 }); // Registers the first identity using a deliberately ambiguous short alias.
identityRegistry.register({ id: 'character:alex-two', canonicalName: 'Alex Two', kind: 'person', aliases: [{ value: 'Alex', kind: 'nickname', source: 'canon:alex-two' }], source: 'canon:alex-two', confidence: 1 }); // Registers a second identity with the same alias to verify ambiguity is surfaced rather than guessed.
const ambiguousAwareness = buildMemoryAwareness({ text: 'Alex sudah datang.', entityRegistry: identityRegistry }); // Runs deterministic alias resolution against the ambiguous short name.
equal(ambiguousAwareness.mentionedEntities[0].resolution.status, 'ambiguous', 'colliding aliases are explicitly marked ambiguous'); // Confirms the engine refuses to choose one character when the registered alias is shared.
assert(ambiguousAwareness.warnings.some(warning => warning.includes('ambiguous')), 'ambiguous entity mentions produce an integration warning'); // Confirms downstream code receives a clear reason to request disambiguation.

equal(classifyMemoryKind('Dhanu tidak suka makanan terlalu manis.'), 'preference', 'preference language receives a separate memory type'); // Confirms the local Indonesian preference cue classifier works without a generative model.
equal(classifyMemoryKind('Bukan Satria, yang dimaksud adalah Hermawan.'), 'correction', 'explicit corrections receive a distinct memory type'); // Confirms corrections can be prioritized and reconciled separately from ordinary statements.
equal(classifyMemoryKind('Dhanu akan berangkat besok.'), 'plan', 'future-tense statements remain plans until the host records completion'); // Confirms temporal intention language is not mistaken for an accomplished event.
equal(classifyMemoryKind('Nadia adalah putri Hermawan.', undefined, 'relationship'), 'relationship', 'explicit semantic labels override local lexical classification'); // Confirms trusted host metadata takes priority over heuristic classification.

const canonA = createMemoryRecords({ id: 'canon:family:a', sourceType: 'immutable-lorebook', text: 'Hermawan adalah ayah Nadia.', kind: 'relationship', segmentRecords: false, access: { visibility: 'public' }, createdAt: 10 }).records[0]; // Creates an accepted canon record with explicit public visibility.
const canonB = createMemoryRecords({ id: 'canon:family:b', sourceType: 'immutable-lorebook', text: 'Hermawan adalah ayah Nadia.', kind: 'relationship', segmentRecords: false, access: { visibility: 'public' }, createdAt: 20 }).records[0]; // Creates an exact duplicate from a second independent source while preserving its separate provenance.
const differentScene = createMemoryRecords({ id: 'canon:family:c', sourceType: 'immutable-lorebook', text: 'Hermawan adalah ayah Nadia.', kind: 'relationship', segmentRecords: false, access: { visibility: 'public' }, sceneId: 'scene:later', createdAt: 30 }).records[0]; // Creates identical wording in a different scene so the consolidation engine must not erase its scene-specific provenance.
const exactResult = consolidateMemories([canonA, canonB, differentScene]); // Runs lossless duplicate analysis over the three independent source records.
equal(exactResult.exactClusters.length, 1, 'only exact duplicates with matching scope form a display cluster'); // Confirms scene-specific records are not consolidated with records from another scene.
equal(exactResult.exactClusters[0].memberRecordIds.length, 2, 'exact duplicate cluster retains both source record IDs'); // Confirms consolidation preserves every original source record.
equal(exactResult.retainedRecordCount, 3, 'consolidation never deletes original memory records'); // Confirms the full source ledger remains intact.
equal(exactResult.displayRecordCount, 2, 'exact duplicate cluster can reduce display repetition without deleting evidence'); // Confirms only the prompt/display count is reduced.
const nearDuplicate = createMemoryRecords({ id: 'canon:family:d', sourceType: 'immutable-lorebook', text: 'Hermawan merupakan ayah Nadia.', kind: 'relationship', segmentRecords: false, access: { visibility: 'public' }, createdAt: 40 }).records[0]; // Creates similar but non-identical wording that must never be silently merged.
const nearResult = consolidateMemories([canonA, nearDuplicate], { similarityThreshold: 0.58 }); // Uses a lower test threshold to make the review-only similarity candidate easy to verify.
equal(nearResult.exactClusters.length, 0, 'near-duplicate wording is never auto-merged'); // Confirms only exact normalized matches can become automatic display clusters.
assert(nearResult.potentialDuplicates.length === 1, 'similar wording is returned as a human-review candidate'); // Confirms fuzzy similarity produces a suggestion rather than a merge or factual reconciliation.
const differentAudience = createMemoryRecords({ id: 'canon:family:private', sourceType: 'immutable-lorebook', text: 'Hermawan adalah ayah Nadia.', kind: 'relationship', segmentRecords: false, access: { visibility: 'private', knownBy: ['character:dhanu'] }, createdAt: 50 }).records[0]; // Creates identical wording under a different access policy.
equal(consolidateMemories([canonA, differentAudience]).exactClusters.length, 0, 'memories with different access scopes are never consolidated together'); // Confirms duplicate detection cannot merge public and private versions.

const lowMemory = createMemoryRecords({ id: 'memory:small-talk', sourceType: 'user-turn', text: 'Tadi cuacanya cerah.', segmentRecords: false, createdAt: 100 }).records[0]; // Creates a low-durability chat observation for importance comparison.
const correctionMemory = createMemoryRecords({ id: 'memory:correction', sourceType: 'user-turn', text: 'Koreksi, Satria bukan saudara kandung Dhanu.', segmentRecords: false, createdAt: 100 }).records[0]; // Creates an explicit relationship correction for importance comparison.
assert(scoreMemoryImportance(correctionMemory) > scoreMemoryImportance(lowMemory), 'explicit continuity corrections receive higher importance than transient small talk'); // Confirms explainable rules prioritize correction memories without requiring model inference.

const sharedSearch = new LorebookSearch(); // Creates one local search engine that the memory engine and context planner will share.
const sharedIndex = new IncrementalMemoryIndex(sharedSearch); // Wraps the existing search engine in the incremental memory-index adapter.
const memory = new RoleplayMemoryEngine({ index: sharedIndex }); // Creates a roleplay memory engine that updates the same search index used by planContext().
const candidate = memory.ingest({ id: 'chat:private-candidate', sourceType: 'user-turn', text: 'Nadia menyimpan dokumen rahasia di ruang kerja penthouse.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_100, access: { visibility: 'public' } }).records[0]; // Ingests an unreviewed candidate that must remain out of normal context even though its visibility is public.
equal(candidate.reviewStatus, 'candidate', 'ordinary chat input defaults to candidate review status'); // Confirms dialogue and narrative from chat are not automatically promoted to accepted canon.
const candidateSearchDefault = memory.search('dokumen rahasia ruang kerja penthouse', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Searches with a valid POV but without enabling candidate review results.
equal(candidateSearchDefault.length, 0, 'unreviewed candidate memories are excluded from normal retrieval by default'); // Confirms the review lifecycle filter is active before ranking.
const candidateSearchReview = memory.search('dokumen rahasia ruang kerja penthouse', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'], includeCandidates: true }); // Runs an explicit review-tool search that may inspect candidate records after the same knowledge gate.
equal(candidateSearchReview.length, 1, 'review tools can explicitly request candidate records'); // Confirms candidate inspection is available without making it the default prompt policy.
const revisionBeforeApproval = memory.index.currentRevision; // Captures the index revision before approving the memory lifecycle state.
memory.setReviewStatus(candidate.id, 'accepted'); // Simulates a trusted reviewer approving the candidate while preserving its original source text and metadata.
assert(memory.index.currentRevision > revisionBeforeApproval, 'review approval updates the affected index entry'); // Confirms lifecycle changes are reflected in the derived search index.
const acceptedSearch = memory.search('dokumen rahasia ruang kerja penthouse', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Repeats the normal strict search after review approval.
equal(acceptedSearch.length, 1, 'accepted public memory becomes retrievable for the permitted NPC'); // Confirms approval updates the derived index and retrieval lifecycle.

const privateMemory = memory.ingest({ id: 'chat:private-dhanu', sourceType: 'manual', text: 'Dhanu mengetahui kode brankas pribadi yang Nadia belum pernah diberi tahu.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_200, access: { visibility: 'private', knownBy: ['character:dhanu'] } }).records[0]; // Adds an accepted private fact explicitly known only by Dhanu.
assert(memory.search('kode brankas pribadi', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }).every(hit => hit.id !== privateMemory.id), 'private knowledge is blocked for an NPC without a direct grant'); // Confirms a strong lexical match cannot bypass the per-character access filter.
assert(memory.search('kode brankas pribadi', { strictKnowledge: true }).length === 0, 'strict mode with no perspective character fails closed'); // Confirms missing NPC identity blocks every memory instead of exposing a narrator-wide result.
assert(memory.search('kode brankas pribadi', { strictKnowledge: true, perspectiveCharacterIds: ['character:dhanu'] }).some(hit => hit.id === privateMemory.id), 'a character explicitly granted a private memory can retrieve it'); // Confirms the intended authorized perspective receives its own private memory.

const indexedRevision = memory.index.currentRevision; // Captures the index revision before a source update for incremental-change assertions.
const repeated = memory.ingest({ id: 'chat:private-candidate', sourceType: 'user-turn', text: 'Nadia menyimpan dokumen rahasia di ruang kerja penthouse.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_100, access: { visibility: 'public' }, reviewStatus: 'accepted' }); // Re-ingests unchanged source content and metadata with an explicit accepted review state.
assert(repeated.index.unchanged.length === 1, 're-ingesting identical accepted content skips reindexing'); // Confirms unchanged text and review metadata do not trigger a redundant postings rebuild.
equal(memory.index.currentRevision, indexedRevision, 'unchanged memory content leaves the index revision stable'); // Confirms no-op synchronization does not create a new revision.
const oldId = repeated.records[0].id; // Stores the stable record ID before changing the source passage.
const replacement = memory.replaceSource({ id: 'chat:private-candidate', sourceType: 'user-turn', text: 'Nadia membaca buku di ruang tamu.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_300, access: { visibility: 'public' }, reviewStatus: 'accepted' }); // Replaces the source passage with a shorter one so stale record IDs must be removed from the index.
assert(!memory.get(oldId), 'editing a source removes stale derived segment records'); // Confirms the source ledger no longer contains the old passage.
assert(!memory.index.searchEngine.has(oldId), 'editing a source removes stale search postings'); // Confirms the old passage cannot remain retrievable through stale index entries.
assert(replacement.index.added.length === 1 || replacement.index.updated.length === 1, 'replacement passage is indexed incrementally'); // Confirms the new passage is inserted or updated without rebuilding unrelated memories.

const unchangedSource = memory.ingest({ id: 'chat:private-candidate', sourceType: 'user-turn', text: 'Nadia membaca buku di ruang tamu.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_300, access: { visibility: 'public' }, reviewStatus: 'accepted' }); // Repeats identical source content and metadata to verify the no-op synchronization path.
assert(unchangedSource.index.unchanged.length === 1, 'unchanged source fingerprints skip reindexing'); // Confirms no postings rebuild occurs when the derived chunk is identical.

const plan = planContext(sharedSearch, { maxContextTokens: 4096, maxOutputTokens: 512, loreShare: 0.55, query: 'Nadia membaca buku di ruang tamu', messages: [], perspectiveCharacterId: 'character:nadia', knowledgeIsolation: 'strict' }); // Runs the actual host context planner against the shared index with strict NPC knowledge isolation.
assert(plan.memories.some(item => item.text.includes('Nadia membaca buku')), 'accepted v3.7 memory records are available to the existing context planner'); // Confirms shared-index memory records can enter normal roleplay context after acceptance.
assert(!plan.memories.some(item => item.text.includes('dokumen rahasia')), 'the context planner excludes stale or replaced memory source text'); // Confirms replaced content does not leak through the shared search index.
const stillCandidate = memory.ingest({ id: 'chat:pending-context', sourceType: 'user-turn', text: 'Satria akan mengadakan rapat tertutup di ruang rapat lantai dua.', kind: 'event', segmentRecords: false, createdAt: 1_800_000_000_400, access: { visibility: 'public' } }).records[0]; // Adds a separate public but unreviewed chat memory to the shared index.
const pendingPlan = planContext(sharedSearch, { maxContextTokens: 4096, maxOutputTokens: 512, loreShare: 0.55, query: 'Satria rapat tertutup ruang rapat lantai dua', messages: [], perspectiveCharacterId: 'character:nadia', knowledgeIsolation: 'strict' }); // Runs the existing context planner against the pending memory under an NPC perspective.
assert(!pendingPlan.memories.some(item => item.id === stillCandidate.id), 'the context planner excludes unreviewed memory candidates from normal prompts'); // Confirms v3.7 review status remains a hard lifecycle gate inside the shared v3.6 prompt planner.
memory.setReviewStatus(stillCandidate.id, 'accepted'); // Approves the candidate through an explicit host/reviewer decision.
const approvedPlan = planContext(sharedSearch, { maxContextTokens: 4096, maxOutputTokens: 512, loreShare: 0.55, query: 'Satria rapat tertutup ruang rapat lantai dua', messages: [], perspectiveCharacterId: 'character:nadia', knowledgeIsolation: 'strict' }); // Repeats context planning after the explicit approval.
assert(approvedPlan.memories.some(item => item.id === stillCandidate.id), 'accepted memory becomes eligible for the existing context planner'); // Confirms the hard lifecycle gate allows the same memory after explicit approval and knowledge filtering.

const importEngine = new RoleplayMemoryEngine(); // Creates an isolated engine to test bulk immutable-lorebook import and source-namespace refresh.
const firstImport = importEngine.importLorebookChunks('campaign-lore', [{ id: 'section-a', text: 'Nadia tinggal di penthouse utama.', order: 10, knowledge: { visibility: 'public' } }, { id: 'section-b', text: 'Satria bekerja sebagai CLO.', order: 20, knowledge: { visibility: 'public' } }], 'revision-1'); // Imports two lorebook sections in one batch while preserving their exact source text and visibility metadata.
equal(firstImport.records.length, 2, 'bulk lorebook import creates one source-backed record per chunk'); // Confirms pre-split lorebook chunks are not resegmented into unrelated pieces.
equal(firstImport.index.added.length, 2, 'bulk lorebook import inserts only the two new records'); // Confirms the derived postings are populated in one incremental batch.
const secondImport = importEngine.importLorebookChunks('campaign-lore', [{ id: 'section-a', text: 'Nadia tinggal di penthouse utama bersama Dhanu.', order: 10, knowledge: { visibility: 'public' } }], 'revision-2'); // Refreshes the namespace with one edited section and removes the section that disappeared.
equal(importEngine.size, 1, 'bulk source refresh removes records for deleted lorebook sections'); // Confirms the source namespace now contains only the latest section.
assert(secondImport.index.removed.length >= 1, 'bulk source refresh reports stale segment IDs removed from the index'); // Confirms stale postings are removed rather than left searchable.

const saved = memory.toJSON(); // Captures the authoritative memory records and derived index manifest for campaign persistence.
const restored = RoleplayMemoryEngine.fromJSON(saved); // Restores the memory ledger and rebuilds the local search postings without any external model.
equal(restored.size, memory.size, 'all source-backed memory records survive JSON persistence'); // Confirms persistence preserves the full memory ledger count.
assert(restored.search('Nadia membaca buku ruang tamu', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }).length > 0, 'restored index remains searchable after deterministic rebuild'); // Confirms the rebuilt index can retrieve an approved memory.
equal(restored.toJSON().indexManifest.entries.length, saved.indexManifest.entries.length, 'restored index manifest retains the same source record count'); // Confirms source-to-index manifest integrity after restoration.
equal(restored.toJSON().indexManifest.revision, saved.indexManifest.revision, 'restored index preserves its incremental manifest revision'); // Confirms snapshot restoration does not reset the persisted index revision counter.

console.log('All v3.7 roleplay memory intelligence and incremental indexing tests passed.'); // Reports successful completion of the standalone memory-engine regression suite.
