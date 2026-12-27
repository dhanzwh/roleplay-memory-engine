import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Tests v4.0 semantic fusion through the same app-facing engine used by roleplay context generation.
import { SemanticRetrievalIndex } from './semanticRetrieval'; // Supplies a local fake-vector index so tests never download or execute the 564 MB model.

function assert(condition: unknown, message: string): asserts condition { // Provides a dependency-free assertion helper for deterministic integration tests.
  if (!condition) throw new Error(`Assertion failed: ${message}`); // Stops the suite when an integration safeguard is broken.
} // Ends assert.

function basis(axis: number): number[] { // Creates a deterministic 128-dimensional unit vector used in place of a real encoder during tests.
  return Array.from({ length: 128 }, (_, index) => index === axis ? 1 : 0); // Returns one unit vector on the selected basis dimension.
} // Ends basis.

const engine = new RoleplayMemoryEngine(); // Creates the full memory engine with its v3.9 knowledge, geography, and review controls.
const publicRecord = engine.ingest({ id: 'source:public-sweden', sourceType: 'manual', text: 'Dhanu dan Nadia melakukan snowy escape di Sweden.', title: 'Sweden winter escape', tags: ['trip', 'winter'], kind: 'event', segmentRecords: false, createdAt: 100, access: { visibility: 'public' }, reviewStatus: 'accepted' }).records[0]; // Adds an accepted public Swedish trip with source-backed country language.
const privateRecord = engine.ingest({ id: 'source:private', sourceType: 'manual', text: 'Dhanu menyimpan percakapan rahasia yang tidak diketahui Nadia.', kind: 'event', segmentRecords: false, createdAt: 101, access: { visibility: 'private', knownBy: ['character:dhanu'] }, reviewStatus: 'accepted' }).records[0]; // Adds a private memory that only Dhanu is explicitly allowed to know.
const swissRecord = engine.ingest({ id: 'source:swiss', sourceType: 'manual', text: 'Dhanu dan Nadia melakukan perjalanan musim dingin di Switzerland.', title: 'Switzerland winter trip', tags: ['trip', 'winter'], kind: 'event', segmentRecords: false, createdAt: 102, access: { visibility: 'public' }, reviewStatus: 'accepted' }).records[0]; // Adds a public Swiss trip as a hard geographic negative for a Sweden query.
const semanticIndex = new SemanticRetrievalIndex(); // Creates the optional semantic sidecar index without adding it to the campaign snapshot.
const publicPayload = engine.createSemanticDocumentPayload(publicRecord.id, [basis(0)]); // Builds exact encoder text and canonical Sweden metadata from the source-backed memory record.
const privatePayload = engine.createSemanticDocumentPayload(privateRecord.id, [basis(0)]); // Builds a semantic document for a private memory to test hard allowlist enforcement.
const swissPayload = engine.createSemanticDocumentPayload(swissRecord.id, [basis(0)]); // Builds a semantic document whose explicit country ID must prevent it entering a Sweden query.
semanticIndex.upsert(publicPayload.document); // Inserts the accepted public Swedish memory into the derived semantic index.
semanticIndex.upsert(privatePayload.document); // Inserts the private memory to prove the engine filters candidates before vector ranking.
semanticIndex.upsert(swissPayload.document); // Inserts the Swiss hard negative to prove the engine filters country identity after vector retrieval too.
const safeHits = engine.searchWithSemantic('Sweden snowy escape', { vectors: [basis(0)] }, semanticIndex, { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Runs hybrid retrieval from Nadia's strict knowledge perspective using the same query vector for every synthetic document.
assert(safeHits.some(hit => hit.id === publicRecord.id), 'semantic hybrid search retrieves an authorized public source memory'); // Confirms the semantic path is integrated with the canonical source ledger.
assert(!safeHits.some(hit => hit.id === privateRecord.id), 'semantic candidates cannot reveal private memories without a character grant'); // Confirms high semantic similarity cannot bypass the existing knowledge graph policy.
assert(!safeHits.some(hit => hit.id === swissRecord.id), 'semantic country lock excludes a Switzerland memory from a Sweden query'); // Confirms country identity applies to semantic results just as it does to lexical results.
const noPerspective = engine.searchWithSemantic('Sweden snowy escape', { vectors: [basis(0)] }, semanticIndex, { strictKnowledge: true }); // Runs strict retrieval without an active NPC ID to verify the fail-closed behavior.
assert(noPerspective.length === 0, 'strict semantic retrieval without a perspective character fails closed'); // Confirms a missing POV never becomes a narrator-wide semantic query.
const sourceTextForEncoding = engine.getSemanticTextForMemory(publicRecord.id); // Gets the exact title/text/tag input that the document encoder must consume before it creates vectors.
assert(sourceTextForEncoding.includes(publicRecord.text), 'document encoder text helper preserves the original memory passage'); // Confirms semantic preprocessing never replaces the actual lorebook or chat text.
const payloadForMissing = engine.createSemanticDocumentPayload(publicRecord.id, [basis(0)]); // Repeats source preparation to assert deterministic encoder text and metadata for the same record.
assert(payloadForMissing.text.includes(publicRecord.text) && (payloadForMissing.document.countryIds ?? []).includes('country:SE'), 'semantic preparation preserves source text and attaches canonical Sweden metadata'); // Confirms semantic indexing uses a separate derived text payload and exact geography anchors.
const context = engine.buildContext('Sweden snowy escape', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'], semanticIndex, semanticQueryVectors: { vectors: [basis(0)] }, semanticSearchOptions: { prefilterK: 16, limit: 10 } }); // Builds the real prompt memory bundle using both BM25F and ColBERT while preserving context-budget and geography safeguards.
assert(context.items.some(item => item.id === publicRecord.id), 'buildContext can activate the optional semantic retriever when index and query vectors are both supplied'); // Confirms the existing app-facing context builder can consume the new hybrid results.
assert(!context.items.some(item => item.id === privateRecord.id || item.id === swissRecord.id), 'context planning excludes both private and geographically mismatched semantic candidates'); // Confirms the final prompt bundle retains the hard privacy and country filters.
const lexicalFallback = engine.buildContext('Sweden snowy escape', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'], semanticIndex }); // Requests semantic retrieval without query vectors to test explicit lexical fallback.
assert(lexicalFallback.warnings.some(warning => warning.includes('BM25F fallback')), 'incomplete semantic configuration emits a warning and retains BM25F fallback'); // Confirms missing Android inference output never causes the app to fail or falsely claim semantic retrieval ran.
console.log('All v4.0 RoleplayMemoryEngine semantic integration tests passed.'); // Reports successful completion of hybrid app integration and hard-filter tests.
