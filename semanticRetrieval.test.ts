import { SemanticRetrievalIndex } from './semanticRetrieval'; // Tests the compressed ColBERT index independently from Android or an external model download.
import { reciprocalRankFuseSources } from './semanticFusion'; // Tests rank fusion without comparing BM25 and MaxSim raw score scales.
import { evaluateSemanticRetrieval, splitJudgmentsByEpisode } from './semanticEvaluation'; // Tests offline relevance metrics and episode-grouped train/validation splits.

function assert(condition: unknown, message: string): asserts condition { // Provides a minimal assertion helper so the test runs without an extra framework dependency.
  if (!condition) throw new Error(`Assertion failed: ${message}`); // Stops the suite immediately when a semantic retrieval invariant is violated.
} // Ends assert.

function vectorAt(index: number): number[] { // Creates deterministic unit basis vectors so expected MaxSim behavior can be checked exactly.
  return Array.from({ length: 128 }, (_, dimension) => dimension === index ? 1 : 0); // Returns a 128-dimensional unit vector on the selected axis.
} // Ends vectorAt.

const index = new SemanticRetrievalIndex(); // Creates a fresh semantic index with the pinned Jina-ColBERT-v2 dimension and model provenance.
index.upsert({ id: 'memory:sweden', vectors: [vectorAt(0), vectorAt(1)], countryIds: ['country:SE'], episodeId: 'episode:sweden-trip', sourceRevision: 'r1' }); // Adds a Swedish trip memory with exact country and event metadata.
index.upsert({ id: 'memory:switzerland', vectors: [vectorAt(2)], countryIds: ['country:CH'], episodeId: 'episode:swiss-trip', sourceRevision: 'r1' }); // Adds a semantically indexed but geographically different Swiss trip as a hard negative.
index.upsert({ id: 'memory:unknown-country', vectors: [vectorAt(0)], countryIds: [], sourceRevision: 'r1' }); // Adds a memory without trusted country metadata to test fail-closed geographic retrieval.
const query = { vectors: [vectorAt(0)] }; // Uses a query vector that exactly matches the Swedish and unknown-country examples.
const safeResults = index.search(query, { allowedDocumentIds: new Set(['memory:sweden', 'memory:switzerland', 'memory:unknown-country']), allowedCountryIds: new Set(['country:SE']), requireCountryMetadata: true, limit: 10 }); // Applies both the upstream privacy allowlist and exact Sweden country scope before MaxSim.
assert(safeResults.length === 1 && safeResults[0].id === 'memory:sweden', 'country filter excludes Switzerland and memories without country metadata for a country-scoped query'); // Confirms MaxSim cannot override an explicit canonical-country constraint.
const privateFiltered = index.search(query, { allowedDocumentIds: new Set(['memory:switzerland']), limit: 10 }); // Supplies an allowlist that contains only the Swiss hard negative.
assert(privateFiltered.length === 1 && privateFiltered[0].id === 'memory:switzerland', 'semantic index searches only the supplied authorized IDs'); // Confirms the vector index itself does not invent a second privacy policy beyond the required upstream allowlist.
const failClosed = index.search(query, { allowedDocumentIds: new Set(), limit: 10 }); // Supplies an empty allowlist to simulate strict knowledge mode with no authorized memories.
assert(failClosed.length === 0, 'an empty privacy allowlist returns no semantic results'); // Confirms a missing permission result cannot become an unrestricted semantic search.
const episodeFiltered = index.search(query, { allowedDocumentIds: new Set(['memory:sweden', 'memory:switzerland']), requiredEpisodeIds: new Set(['episode:sweden-trip']), limit: 10 }); // Restricts candidates to one exact event ID even when another memory has matching words.
assert(episodeFiltered.length === 1 && episodeFiltered[0].id === 'memory:sweden', 'episode filter preserves event identity independently of location or semantic similarity'); // Confirms a visit-specific lookup cannot substitute a different trip.
const masked = index.search({ vectors: [vectorAt(2), vectorAt(0)], scoringMask: [false, true] }, { allowedDocumentIds: new Set(['memory:sweden', 'memory:switzerland']), limit: 10 }); // Masks the Switzerland-like query token so only the Swedish vector should contribute to MaxSim.
assert(masked[0]?.id === 'memory:sweden', 'query scoring mask excludes non-scoring special or expansion tokens'); // Confirms model-provided scoring masks remain part of late-interaction scoring.
const snapshot = index.toJSON(); // Exports the derived semantic index with model and quantized-vector provenance.
const restored = SemanticRetrievalIndex.fromJSON(snapshot); // Restores the same vectors after checking model identity, dimensions, scales, and integer bounds.
assert(JSON.stringify(Array.from(restored.get('memory:sweden')!.tokenVectorBytes)) === JSON.stringify(Array.from(index.get('memory:sweden')!.tokenVectorBytes)), 'JSON snapshot restore preserves exact packed INT8 token bytes'); // Confirms no requantization drift occurs during portable JSON semantic-index persistence.
const binarySnapshot = index.toBinary(); // Exports the preferred compact binary format for mobile persistence instead of inflating every INT8 byte into JSON.
const binaryRestored = SemanticRetrievalIndex.fromBinary(binarySnapshot); // Restores the binary sidecar after validating model provenance, dimensions, byte counts, and float scales.
assert(JSON.stringify(Array.from(binaryRestored.get('memory:sweden')!.tokenVectorBytes)) === JSON.stringify(Array.from(index.get('memory:sweden')!.tokenVectorBytes)), 'binary sidecar restores exact packed INT8 token bytes'); // Confirms the recommended Android storage format is lossless.
assert(binarySnapshot.byteLength < JSON.stringify(snapshot).length * 2, 'binary sidecar remains compact relative to its JSON metadata representation'); // Guards against accidentally serializing signed-byte values as large decimal arrays again.
const fused = reciprocalRankFuseSources([{ source: 'bm25f', hits: [{ id: 'memory:sweden', score: 4 }, { id: 'memory:switzerland', score: 3 }] }, { source: 'colbert', hits: [{ id: 'memory:switzerland', score: 9 }, { id: 'memory:sweden', score: 8 }] }]); // Merges two intentionally disagreeing retrievers using rank positions rather than incompatible raw scores.
assert(fused.length === 2 && fused[0].id === 'memory:sweden', 'RRF combines lexical and semantic ranks with deterministic tie handling'); // Confirms equal cross-source rank contributions resolve consistently by ID when total scores tie.
const metrics = evaluateSemanticRetrieval([{ queryId: 'q1', relevantGrades: { a: 3, b: 1 }, retrievedIds: ['a', 'x', 'b'] }], 2); // Evaluates one small labelled ranking where one relevant item appears first and the second relevant item falls outside the cutoff.
assert(metrics.queryCount === 1 && metrics.meanRecallAtK === 0.5 && metrics.meanMrr === 1, 'retrieval metrics correctly calculate recall and reciprocal rank'); // Confirms relevance metrics are grounded in explicit human labels.
const split = splitJudgmentsByEpisode([{ queryId: 'q1', episodeGroupId: 'episode:a' }, { queryId: 'q2', episodeGroupId: 'episode:a' }, { queryId: 'q3', episodeGroupId: 'episode:b' }, { queryId: 'q4', episodeGroupId: 'episode:c' }], 0.34); // Splits paraphrase queries by event group rather than allowing one event to leak into both evaluation partitions.
assert(!split.train.some(item => split.validation.some(validation => validation.episodeGroupId === item.episodeGroupId)), 'all paraphrases from one episode stay in the same evaluation partition'); // Confirms grouped evaluation avoids inflated metrics caused by near-duplicate query leakage.
console.log('All v4.0 semantic retrieval, privacy, geography, fusion, and evaluation tests passed.'); // Reports successful completion of the model-independent v4.0 regression suite.
