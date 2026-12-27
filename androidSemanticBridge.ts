/** v4.0 Android bridge adapter: connects the Kotlin ONNX/tokenizer service to the TypeScript memory engine and keeps BM25F fallback available. */ // Explains that native inference is supplied by the Android host while search policy and memory permissions remain in TypeScript.

import { JINA_COLBERT_V2_ANDROID } from './semanticModelConfig'; // Reuses the pinned model limits so the native bridge and TypeScript index agree on vector dimensions and token counts.
import { SemanticRetrievalIndex } from './semanticRetrieval'; // Stores the derived per-token vectors in the independent mobile semantic index.
import type { SemanticQueryVectors } from './semanticRetrieval'; // Defines the query token-vector result returned by the native ONNX runner.
import type { MemoryContextOptions, MemoryContextResult, RoleplayMemoryEngine } from './roleplayMemoryEngine'; // Connects native inference to the existing app-facing context planner and its permission-aware search options.
import type { MemoryAwarenessFrame } from './memoryIntelligence'; // Preserves current-turn action/dialogue awareness when semantic context is built.

export interface SemanticDocumentVectors { // Defines token vectors plus their reference scoring mask for one document passage.
  vectors: number[][]; // Contains one 128-dimensional output vector for each document token emitted by the Jina ONNX model.
  scoringMask: boolean[]; // Marks exactly which document token vectors the reference document encoder includes in MaxSim.
} // Ends SemanticDocumentVectors.

export interface AndroidColbertBridge { // Defines the small native bridge surface that the Android app must expose to TypeScript.
  encodeQuery(text: string): Promise<SemanticQueryVectors>; // Runs Jina's query-specific tokenizer path and ONNX inference locally, then returns query vectors and their scoring mask.
  encodeDocument(text: string): Promise<SemanticDocumentVectors>; // Runs Jina's separate document-specific tokenizer path and ONNX inference for initial or incremental indexing.
} // Ends AndroidColbertBridge.

function validateVectors(vectors: number[][], scoringMask: boolean[], maximumTokens: number, label: string): void { // Validates native output before it can enter the semantic index or retrieval pipeline.
  if (!vectors.length || vectors.length > maximumTokens) throw new Error(`${label} must contain between one and ${maximumTokens} token vectors.`); // Rejects empty outputs and token counts that contradict the pinned query/document encoder limits.
  if (scoringMask.length !== vectors.length) throw new Error(`${label} scoring mask length does not match the vector count.`); // Prevents special, padding, or expansion tokens from being scored at the wrong positions.
  if (!scoringMask.some(Boolean)) throw new Error(`${label} scoring mask excludes every token.`); // Rejects a broken mask that would produce an undefined MaxSim score.
  for (let tokenIndex = 0; tokenIndex < vectors.length; tokenIndex++) { // Validates every token vector independently so one malformed tensor cannot poison the full ranking.
    const vector = vectors[tokenIndex]; // Reads the current token's floating-point representation returned by ONNX Runtime.
    if (vector.length !== JINA_COLBERT_V2_ANDROID.vectorDimension) throw new Error(`${label} token ${tokenIndex} has ${vector.length} dimensions; expected ${JINA_COLBERT_V2_ANDROID.vectorDimension}.`); // Enforces the exact 128-dimensional model output contract.
    if (vector.some(value => !Number.isFinite(value))) throw new Error(`${label} token ${tokenIndex} contains a non-finite value.`); // Rejects NaN and Infinity before they can corrupt centroids or MaxSim scores.
  } // Ends per-token validation.
} // Ends validateVectors.

export class AndroidColbertSemanticAdapter { // Coordinates native ColBERT inference, semantic-index maintenance, hybrid retrieval, and safe lexical fallback.
  constructor(private readonly engine: RoleplayMemoryEngine, readonly index: SemanticRetrievalIndex, private readonly bridge: AndroidColbertBridge) {} // Keeps one engine, one derived index, and one native inference bridge together without moving privacy logic into Kotlin.

  async indexMemory(memoryId: string): Promise<void> { // Encodes and indexes exactly one source memory for initial setup or incremental updates.
    const sourceText = this.engine.getSemanticTextForMemory(memoryId); // Gets the exact deterministic title/text/tag payload tied to the original source memory.
    const encoded = await this.bridge.encodeDocument(sourceText); // Runs the document-specific Jina tokenizer and local ONNX model through the host's Android bridge.
    validateVectors(encoded.vectors, encoded.scoringMask, JINA_COLBERT_V2_ANDROID.recommendedDocumentTokens, `Document ${memoryId}`); // Verifies model output and the 256-token mobile document limit before creating an index entry.
    const payload = this.engine.createSemanticDocumentPayload(memoryId, encoded.vectors, encoded.scoringMask); // Attaches canonical country, location, episode, and source-revision metadata from the authoritative memory ledger.
    this.index.upsert(payload.document); // Replaces only this memory's derived semantic vectors without changing the original lorebook or campaign record.
  } // Ends indexMemory.

  async indexMemories(memoryIds: string[]): Promise<{ indexed: string[]; failed: Array<{ id: string; message: string }> }> { // Processes changed memories sequentially to avoid running multiple 560M-parameter encodes concurrently on a mobile device.
    const indexed: string[] = []; // Collects IDs successfully embedded and stored in the semantic sidecar.
    const failed: Array<{ id: string; message: string }> = []; // Collects isolated failures so one problematic memory does not stop the rest of the incremental batch.
    for (const memoryId of [...new Set(memoryIds)]) { // Deduplicates the caller's change list while preserving its original order.
      try { await this.indexMemory(memoryId); indexed.push(memoryId); } catch (error) { failed.push({ id: memoryId, message: error instanceof Error ? error.message : String(error) }); } // Records per-memory success or failure while continuing through the remaining updates.
    } // Ends sequential indexing.
    return { indexed, failed }; // Returns a complete report so the host can retry failed records and persist the updated index.
  } // Ends indexMemories.

  async buildContext(query: string, options: MemoryContextOptions = {}, awareness?: MemoryAwarenessFrame): Promise<MemoryContextResult> { // Encodes the current query locally and asks the existing memory engine to build a perspective-safe hybrid context bundle.
    try { // Keeps inference failures from taking down the roleplay turn when the lexical engine is still usable.
      const queryVectors = await this.bridge.encodeQuery(query); // Runs Jina's query-specific encoder path and returns token-level vectors from the Android model.
      if (!queryVectors.scoringMask) throw new Error('The Android Jina bridge must return the reference query scoring mask; treating padding tokens as content is not allowed.'); // Refuses to guess which query vectors participate in MaxSim when the model adapter omits its scoring mask.
      validateVectors(queryVectors.vectors, queryVectors.scoringMask, JINA_COLBERT_V2_ANDROID.maxQueryTokens, 'Query'); // Validates the 32-token query limit and rejects malformed native output before retrieval.
      return this.engine.buildContext(query, { ...options, semanticIndex: this.index, semanticQueryVectors: queryVectors }, awareness); // Injects the local semantic vectors into the existing planner, which still applies privacy, geography, episode, and token-budget rules.
    } catch (error) { // Handles missing model assets, tokenizer mismatch, ONNX errors, or native bridge failures.
      const fallback = this.engine.buildContext(query, { ...options, semanticIndex: undefined, semanticQueryVectors: undefined, semanticSearchOptions: undefined }, awareness); // Re-runs the same context request through BM25F without pretending semantic retrieval succeeded.
      fallback.warnings.push(`ColBERT unavailable for this turn; BM25F fallback was used. ${error instanceof Error ? error.message : String(error)}`); // Reports the real failure so the app can display diagnostics or queue a retry without interrupting roleplay.
      return fallback; // Preserves roleplay continuity when optional semantic inference is unavailable.
    } // Ends inference fallback handling.
  } // Ends buildContext.

  exportBinaryIndex(): Uint8Array { // Exports the compact RPMI binary semantic sidecar for app-private local storage.
    return this.index.toBinary(); // Uses packed INT8 bytes and float32 scales rather than expanding every vector component into JSON numbers.
  } // Ends exportBinaryIndex.

  static restore(engine: RoleplayMemoryEngine, binaryIndex: Uint8Array, bridge: AndroidColbertBridge): AndroidColbertSemanticAdapter { // Restores a separate semantic index while keeping campaign memory and lorebook files independent.
    const index = SemanticRetrievalIndex.fromBinary(binaryIndex); // Validates RPMI schema, model ID, artifact checksum, dimensions, and vector payload bounds before loading.
    return new AndroidColbertSemanticAdapter(engine, index, bridge); // Reconnects the restored index to the host engine and Android inference implementation.
  } // Ends restore.
} // Ends AndroidColbertSemanticAdapter.
