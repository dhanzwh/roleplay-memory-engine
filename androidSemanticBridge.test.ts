import { AndroidColbertSemanticAdapter } from './androidSemanticBridge'; // Tests the Android ONNX bridge contract without loading the external 564 MB model.
import type { AndroidColbertBridge } from './androidSemanticBridge'; // Supplies a deterministic fake native bridge for integration tests.
import { RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Exercises the same source ledger and prompt planner used by the application.
import { SemanticRetrievalIndex } from './semanticRetrieval'; // Creates the compact sidecar used by Android semantic retrieval.
import { JINA_COLBERT_V2_ANDROID, assertPersonalNonCommercialUse } from './semanticModelConfig'; // Reads the pinned model-specific tokenizer and license manifest.

function assert(condition: unknown, message: string): asserts condition { // Provides a dependency-free assertion helper for the Android adapter suite.
  if (!condition) throw new Error(`Assertion failed: ${message}`); // Stops the suite as soon as a native-bridge or fallback contract is broken.
} // Ends assert.

function basis(axis: number): number[] { // Creates a predictable 128-dimensional vector without depending on the Jina checkpoint.
  return Array.from({ length: 128 }, (_, index) => index === axis ? 1 : 0); // Returns one unit vector on the selected axis.
} // Ends basis.

const engine = new RoleplayMemoryEngine(); // Creates a fresh roleplay memory engine with the existing knowledge and geography safeguards.
const memory = engine.ingest({ id: 'source:android', sourceType: 'manual', title: 'Sweden winter trip', text: 'Dhanu and Nadia travelled through Sweden during a snowy escape.', tags: ['Sweden', 'winter'], kind: 'event', segmentRecords: false, createdAt: 1, access: { visibility: 'public' }, reviewStatus: 'accepted' }).records[0]; // Adds one accepted source memory that the adapter can encode.
let documentInput = ''; // Captures the exact string sent to the document encoder for comparison with the source-memory helper.
let queryInput = ''; // Captures the exact string sent to the query encoder for diagnostics.
const fakeBridge: AndroidColbertBridge = { // Implements the two native methods with deterministic vectors while preserving the production interface.
  async encodeQuery(text: string) { queryInput = text; return { vectors: [basis(0)], scoringMask: [true] }; }, // Simulates query-side ONNX output and returns its exact token-scoring mask.
  async encodeDocument(text: string) { documentInput = text; return { vectors: [basis(0), basis(1)], scoringMask: [true, true] }; } // Simulates document-side ONNX output using a separate two-token passage representation.
}; // Ends fakeBridge.
const adapter = new AndroidColbertSemanticAdapter(engine, new SemanticRetrievalIndex(), fakeBridge); // Connects the test engine, empty semantic sidecar, and fake native inference service.

async function run(): Promise<void> { // Runs asynchronous adapter operations in a deterministic order.
  assert(JINA_COLBERT_V2_ANDROID.artifactMetadataRevision === '6392a2804e167294b5c977b3fddce4d0da0ac0c1', 'model manifest pins the reviewed upstream artifact.metadata revision'); // Protects tokenizer recipe provenance against silent upstream changes.
  assert(JINA_COLBERT_V2_ANDROID.queryMarker === '[QueryMarker]' && JINA_COLBERT_V2_ANDROID.documentMarker === '[DocumentMarker]', 'model manifest pins Jina task-specific query and document markers'); // Prevents a future config edit from silently replacing the checkpoint's asymmetric task markers.
  assert(JINA_COLBERT_V2_ANDROID.queryExpansionToken === '[MASK]' && JINA_COLBERT_V2_ANDROID.maxQueryTokens === 32 && JINA_COLBERT_V2_ANDROID.attendToMaskTokens, 'model manifest pins fixed 32-position MASK query expansion with mask attention'); // Protects the exact query-expansion recipe declared in Jina artifact.metadata.
  assert(JINA_COLBERT_V2_ANDROID.referenceDocumentTokens === 300 && JINA_COLBERT_V2_ANDROID.recommendedDocumentTokens === 256 && JINA_COLBERT_V2_ANDROID.maskPunctuation, 'mobile document cap is distinguished from Jina reference cap and punctuation scoring mask'); // Ensures the app-specific shorter limit is not mistaken for the upstream recipe.
  assertPersonalNonCommercialUse('personal-non-commercial'); // Confirms the selected model manifest permits the user's configured personal non-commercial use.
  let commercialUseRejected = false; // Tracks whether the license guard correctly blocks an explicitly commercial configuration.
  try { assertPersonalNonCommercialUse('commercial'); } catch { commercialUseRejected = true; } // Invokes the guard with a forbidden commercial use case and records its expected rejection.
  assert(commercialUseRejected, 'license guard rejects commercial deployment'); // Prevents later integration changes from silently weakening the CC-BY-NC usage restriction.
  await adapter.indexMemory(memory.id); // Encodes and indexes the accepted memory through the same public adapter method used by the app.
  assert(documentInput.includes(memory.text), 'native document encoder receives the unchanged source memory text'); // Confirms derived encoding does not rewrite or normalize the original memory passage.
  const context = await adapter.buildContext('Sweden snowy escape', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Encodes the query and invokes the real hybrid context planner from Nadia's perspective.
  assert(queryInput === 'Sweden snowy escape', 'native query encoder receives the original user query'); // Confirms the adapter does not silently rewrite roleplay query wording.
  assert(context.items.some(item => item.id === memory.id), 'Android semantic results can reach the roleplay context when authorized'); // Confirms document/query inference is connected through the real memory engine.
  const binary = adapter.exportBinaryIndex(); // Exports the compact semantic index in the recommended Android RPMI binary format.
  const restored = AndroidColbertSemanticAdapter.restore(engine, binary, fakeBridge); // Recreates the app adapter from the binary index without modifying campaign memory.
  const restoredContext = await restored.buildContext('Sweden snowy escape', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Runs retrieval again from the restored index to verify persistence.
  assert(restoredContext.items.some(item => item.id === memory.id), 'restored Android binary semantic index remains searchable'); // Confirms index persistence retains the source memory identity and its vectors.
  const brokenBridge: AndroidColbertBridge = { async encodeQuery() { throw new Error('test model not installed'); }, async encodeDocument() { throw new Error('test model not installed'); } }; // Simulates a missing model or ONNX runtime failure that must not interrupt a roleplay turn.
  const fallbackAdapter = new AndroidColbertSemanticAdapter(engine, new SemanticRetrievalIndex(), brokenBridge); // Connects an empty semantic index and deliberately failing inference service.
  const fallbackContext = await fallbackAdapter.buildContext('Sweden snowy escape', { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] }); // Requests context while semantic inference is unavailable.
  assert(fallbackContext.items.some(item => item.id === memory.id), 'BM25F fallback keeps an authorized source memory available'); // Confirms the lexical search path remains fully usable without model assets.
  assert(fallbackContext.warnings.some(warning => warning.includes('BM25F fallback')), 'semantic runtime failures are surfaced as a clear fallback warning'); // Confirms the application can distinguish lexical-only results from successful ColBERT retrieval.
  console.log('All v4.0 Android bridge, binary persistence, and BM25F fallback tests passed.'); // Reports completion of the native-bridge contract suite.
} // Ends run.

void run(); // Starts the asynchronous tests without adding a test-framework dependency.
