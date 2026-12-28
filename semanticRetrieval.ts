/** v4.0 ColBERT index: stores compressed per-token document vectors and performs a bounded coarse shortlist followed by exact MaxSim reranking. */ // Explains the model-independent index layer that accepts vectors from the Android ONNX encoder or an offline document encoder.

import { JINA_COLBERT_V2_ANDROID } from './semanticModelConfig'; // Reuses the pinned vector dimensions and index schema instead of repeating model constants.

export interface SemanticVectorDocumentInput { // Defines the vector payload supplied by a trusted document encoder for one source memory.
  id: string; // Uses the same stable memory-record ID as the lexical index so rank fusion can join both retrievers.
  vectors: number[][]; // Supplies one 128-dimensional late-interaction vector per scored document token.
  scoringMask?: boolean[]; // Marks vectors that the model's reference encoder says should contribute to MaxSim, excluding padding or unscored tokens.
  countryIds?: string[]; // Stores exact canonical country IDs derived from trusted source text, location metadata, or linked episode metadata.
  episodeId?: string; // Links the semantic vectors to one exact event so two visits to the same place stay distinct.
  locationId?: string; // Links the vectors to a canonical venue or region when the host has explicitly resolved it.
  sourceRevision?: string; // Lets incremental indexing identify whether the source-backed memory or encoder configuration changed.
} // Ends SemanticVectorDocumentInput.

export interface SemanticVectorDocument { // Defines one stored semantic-index entry without duplicating or rewriting the original memory text.
  id: string; // Retains the authoritative memory ID used by knowledge and review filters.
  tokenVectorBytes: Int8Array; // Stores every signed INT8 token vector contiguously so the Android index uses one byte per vector component.
  tokenScales: Float32Array; // Stores one float32 dequantization scale per token instead of allocating one JavaScript object per token.
  centroid: Float32Array; // Stores one normalized document mean vector for a cheap first-stage candidate shortlist.
  countryIds: string[]; // Retains exact country anchors so semantic similarity cannot override geographic identity.
  episodeId?: string; // Preserves the unique visit/event identity independently of shared places.
  locationId?: string; // Preserves a canonical location link when supplied by the host.
  sourceRevision?: string; // Records the source revision used to produce the embedding vectors.
  vectorCount: number; // Reports the number of scored document token vectors stored for this memory.
} // Ends SemanticVectorDocument.

export interface SemanticQueryVectors { // Defines query-side ColBERT vectors produced by the Android ONNX model adapter.
  vectors: number[][]; // Supplies one floating-point 128-dimensional vector per scored query token.
  scoringMask?: boolean[]; // Marks the query vectors retained by the reference query encoder for MaxSim.
} // Ends SemanticQueryVectors.

export interface SemanticSearchOptions { // Defines all candidate limits and identity filters needed for safe semantic retrieval.
  allowedDocumentIds: ReadonlySet<string>; // Requires a precomputed hard-permission allowlist from the authoritative memory index; missing or empty allowlists return no results.
  limit?: number; // Caps the final MaxSim-ranked result count after the coarse shortlist.
  prefilterK?: number; // Caps the number of document centroids sent to the more expensive token-level MaxSim stage.
  allowedCountryIds?: ReadonlySet<string>; // Restricts candidates to explicitly allowed canonical countries when a country-scoped query is active.
  requiredEpisodeIds?: ReadonlySet<string>; // Optionally restricts retrieval to a set of exact episodic event IDs.
  requireCountryMetadata?: boolean; // Fails closed for semantic documents without an exact country anchor when the current query explicitly names a country.
} // Ends SemanticSearchOptions.

export interface SemanticSearchHit { // Defines one semantic result and its coarse plus late-interaction diagnostics.
  id: string; // Identifies the original memory record.
  score: number; // Contains the exact MaxSim score, with higher values indicating a stronger late-interaction match.
  coarseScore: number; // Contains the document-centroid similarity used only for shortlist selection.
  rank: number; // Reports the final one-based MaxSim rank.
  vectorCount: number; // Reports the number of document token vectors used for the final score.
  countryIds: string[]; // Exposes the trusted country anchors used by the geographic filter.
  episodeId?: string; // Exposes the event identity for debugging and episode-aware ranking.
} // Ends SemanticSearchHit.

export interface SemanticVectorDocumentSnapshot { // Defines the compact JSON snapshot shape for one document's binary vector payload.
  id: string; // Retains the source-backed memory ID used by permission checks and lexical/semantic fusion.
  tokenVectorBytesBase64: string; // Encodes the contiguous INT8 vector bytes in Base64 so JSON does not expand each byte into a decimal number.
  tokenScales: number[]; // Stores small per-token float32 scales as plain numbers for portable JSON restoration.
  centroid: number[]; // Stores the 128-value coarse-retrieval centroid as ordinary JSON numbers.
  countryIds: string[]; // Preserves exact canonical country anchors used by hard geographic constraints.
  episodeId?: string; // Preserves the distinct narrative event identity associated with this memory.
  locationId?: string; // Preserves the registered location identity associated with this memory.
  sourceRevision?: string; // Records the source revision that produced these vectors.
  vectorCount: number; // Records the number of per-token vectors encoded in the byte payload.
} // Ends SemanticVectorDocumentSnapshot.

export interface SemanticIndexSnapshot { // Defines a portable JSON-compatible snapshot for the derived vector index.
  version: 1; // Identifies this semantic-index file format independently from the roleplay campaign snapshot.
  modelId: string; // Pins the base model identity associated with the vectors.
  artifactSha256: string; // Pins the exact model weights used to produce the vectors.
  vectorDimension: number; // Prevents a 64-dimensional or other model index from being mixed with 128-dimensional vectors.
  revision: number; // Tracks successful semantic-index changes for incremental synchronization.
  documents: SemanticVectorDocumentSnapshot[]; // Stores Base64-compressed token vectors and trusted metadata without storing source text.
} // Ends SemanticIndexSnapshot.

export interface SemanticBinaryDocumentMetadata { // Defines the metadata-only header entry for the compact Android sidecar.
  id: string; // Identifies the original memory record represented by this document's vectors.
  countryIds: string[]; // Preserves exact country anchors for hard geographic filters.
  episodeId?: string; // Preserves a unique event identity independently from its shared location.
  locationId?: string; // Preserves a canonical place identity when the host resolved one.
  sourceRevision?: string; // Associates the vectors with the source revision used by incremental indexing.
  vectorCount: number; // States how many token vectors follow this metadata entry in the binary payload.
} // Ends SemanticBinaryDocumentMetadata.

export interface SemanticBinarySnapshotHeader { // Defines the small JSON header stored before the packed binary vector payload.
  version: 1; // Identifies the binary container schema independently from campaign saves.
  modelId: string; // Pins the base model identity used for every token vector in this file.
  artifactSha256: string; // Pins the exact quantized ONNX artifact used to produce the vectors.
  vectorDimension: number; // Records the token-vector dimension expected by the MaxSim implementation.
  revision: number; // Stores the semantic-index revision for incremental sync diagnostics.
  documents: SemanticBinaryDocumentMetadata[]; // Lists metadata only; numerical vectors follow in a separate compact payload.
} // Ends SemanticBinarySnapshotHeader.

const clampInt = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, Math.floor(Number.isFinite(value) ? value : minimum))); // Bounds user-controlled limits so an app cannot accidentally request an unbounded MaxSim pass.

function assertFiniteVector(vector: ArrayLike<number>, expectedDimension: number, label: string): void { // Rejects malformed encoder output before corrupt vectors enter a persistent search index.
  if (vector.length !== expectedDimension) throw new Error(`${label} must contain exactly ${expectedDimension} dimensions, received ${vector.length}.`); // Enforces the model's documented 128-dimensional output contract.
  for (let index = 0; index < vector.length; index++) if (!Number.isFinite(vector[index])) throw new Error(`${label} contains a non-finite component at index ${index}.`); // Prevents NaN or Infinity values from poisoning candidate ranks even when the input is a typed array.
} // Ends assertFiniteVector.

function normalizeVector(vector: number[]): number[] { // Normalizes one token vector so the centroid shortlist and MaxSim use cosine-compatible dot products.
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)); // Calculates the Euclidean norm without external math libraries.
  if (!Number.isFinite(norm) || norm < 1e-12) throw new Error('Semantic encoder returned a zero-length or invalid token vector.'); // Rejects vectors that cannot safely be normalized.
  return vector.map(value => value / norm); // Returns a new normalized vector without mutating the encoder-owned array.
} // Ends normalizeVector.

function meanCentroid(vectors: number[][]): number[] { // Builds a compact per-document summary vector for the coarse shortlist stage.
  const dimension = JINA_COLBERT_V2_ANDROID.vectorDimension; // Uses the pinned output dimension so the centroid has the same shape as each token vector.
  const mean = Array.from({ length: dimension }, () => 0); // Allocates one accumulator per vector dimension.
  for (const vector of vectors) for (let index = 0; index < dimension; index++) mean[index] += vector[index]; // Adds every normalized token vector into the document mean.
  for (let index = 0; index < dimension; index++) mean[index] /= vectors.length; // Converts the accumulated sums into a mean representation.
  return normalizeVector(mean); // Normalizes the centroid for dot-product similarity with a similarly normalized query mean.
} // Ends meanCentroid.

function quantizeTokenVectors(vectors: number[][]): { bytes: Int8Array; scales: Float32Array } { // Packs a document's token vectors into one contiguous INT8 buffer and a compact float32 scale array for mobile memory efficiency.
  const dimension = JINA_COLBERT_V2_ANDROID.vectorDimension; // Uses the pinned model dimension to calculate exact byte offsets for every token.
  const bytes = new Int8Array(vectors.length * dimension); // Allocates exactly one signed byte for each quantized vector component.
  const scales = new Float32Array(vectors.length); // Allocates one four-byte dequantization scale for every document token.
  for (let tokenIndex = 0; tokenIndex < vectors.length; tokenIndex++) { // Converts each normalized token vector without creating a persistent JavaScript array per token.
    const vector = vectors[tokenIndex]; // Reads the current normalized token vector from the temporary encoder output.
    let maximum = 0; // Tracks the largest absolute component for symmetric signed INT8 quantization.
    for (const value of vector) maximum = Math.max(maximum, Math.abs(value)); // Finds the maximum magnitude using a bounded scalar loop.
    const scale = maximum > 0 ? maximum / 127 : 1 / 127; // Avoids division by zero while using the available -127..127 integer range.
    scales[tokenIndex] = scale; // Stores the token-specific scale needed to approximate its original normalized values.
    const offset = tokenIndex * dimension; // Calculates the start of this token's contiguous vector inside the shared byte buffer.
    for (let dimensionIndex = 0; dimensionIndex < dimension; dimensionIndex++) bytes[offset + dimensionIndex] = Math.max(-127, Math.min(127, Math.round(vector[dimensionIndex] / scale))); // Quantizes every component into one signed byte without a separate token object.
  } // Ends the per-token quantization loop.
  return { bytes, scales }; // Returns compact typed arrays whose payload size is close to the actual INT8 representation.
} // Ends quantizeTokenVectors.

function encodeBase64(bytes: Uint8Array): string { // Encodes typed vector bytes without relying on Node Buffer or browser-only btoa globals.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; // Defines the standard Base64 alphabet used by portable JSON snapshots.
  let output = ''; // Accumulates the encoded text representation of the binary payload.
  for (let index = 0; index < bytes.length; index += 3) { // Processes three source bytes per four Base64 characters.
    const first = bytes[index]; // Reads the first byte of the current Base64 group.
    const hasSecond = index + 1 < bytes.length; // Checks whether a second byte exists in the final partial group.
    const hasThird = index + 2 < bytes.length; // Checks whether a third byte exists in the final partial group.
    const second = hasSecond ? bytes[index + 1] : 0; // Supplies zero only for bit packing when the second source byte is absent.
    const third = hasThird ? bytes[index + 2] : 0; // Supplies zero only for bit packing when the third source byte is absent.
    const packed = (first << 16) | (second << 8) | third; // Packs the current three bytes into a 24-bit integer.
    output += alphabet[(packed >> 18) & 63]; // Writes the first six-bit Base64 symbol.
    output += alphabet[(packed >> 12) & 63]; // Writes the second six-bit Base64 symbol.
    output += hasSecond ? alphabet[(packed >> 6) & 63] : '='; // Writes the third symbol or padding when only one byte remains.
    output += hasThird ? alphabet[packed & 63] : '='; // Writes the fourth symbol or padding when fewer than three bytes remain.
  } // Ends the binary-to-text loop.
  return output; // Returns the JSON-safe binary payload.
} // Ends encodeBase64.

function decodeBase64(value: string): Uint8Array { // Restores a Base64 snapshot into a compact byte array without platform-specific binary APIs.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; // Uses the same Base64 alphabet as the encoder to guarantee a reversible mapping.
  if (value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Semantic index contains an invalid Base64 vector payload.'); // Rejects truncated or malformed serialized vector data before allocating the index.
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0; // Calculates how many encoded padding symbols represent absent source bytes.
  const output = new Uint8Array((value.length / 4) * 3 - padding); // Allocates exactly the decoded byte count rather than a larger intermediate buffer.
  let outputIndex = 0; // Tracks the next byte position in the decoded vector buffer.
  for (let index = 0; index < value.length; index += 4) { // Decodes each four-character Base64 group into up to three bytes.
    const first = alphabet.indexOf(value[index]); // Resolves the first encoded six-bit value.
    const second = alphabet.indexOf(value[index + 1]); // Resolves the second encoded six-bit value.
    const third = value[index + 2] === '=' ? 0 : alphabet.indexOf(value[index + 2]); // Treats padding as zero only during bit reconstruction.
    const fourth = value[index + 3] === '=' ? 0 : alphabet.indexOf(value[index + 3]); // Treats the final padding symbol as absent source data.
    const packed = (first << 18) | (second << 12) | (third << 6) | fourth; // Reconstructs the packed 24-bit group.
    if (outputIndex < output.length) output[outputIndex++] = (packed >> 16) & 255; // Restores the first byte when the decoded payload still has space.
    if (outputIndex < output.length) output[outputIndex++] = (packed >> 8) & 255; // Restores the second byte when it exists in the original payload.
    if (outputIndex < output.length) output[outputIndex++] = packed & 255; // Restores the third byte when it exists in the original payload.
  } // Ends the Base64 decoding loop.
  return output; // Returns the reconstructed binary data for Int8Array restoration.
} // Ends decodeBase64.

function sameSequence(left: ArrayLike<number>, right: ArrayLike<number>): boolean { // Compares typed numeric sequences uniformly for packed bytes, scales, and centroids.
  if (left.length !== right.length) return false; // Rejects unequal dimensions before comparing any values.
  for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return false; // Stops at the first differing element for deterministic exact equality.
  return true; // Reports equality only after every element has matched.
} // Ends sameSequence.

function dot(left: ArrayLike<number>, right: ArrayLike<number>): number { // Calculates a dot product for normalized query and typed-array document centroids.
  let total = 0; // Initializes the scalar accumulator.
  for (let index = 0; index < left.length; index++) total += left[index] * right[index]; // Accumulates matching dimensions in deterministic order.
  return total; // Returns cosine-compatible similarity because both inputs are normalized.
} // Ends dot.

function quantizedDot(query: number[], document: SemanticVectorDocument, tokenIndex: number): number { // Scores one query token against one packed document token without allocating a temporary vector.
  let total = 0; // Initializes the late-interaction dot-product accumulator.
  const offset = tokenIndex * JINA_COLBERT_V2_ANDROID.vectorDimension; // Calculates the token's start position in the contiguous document byte buffer.
  for (let index = 0; index < query.length; index++) total += query[index] * document.tokenVectorBytes[offset + index]; // Multiplies the normalized query component by the corresponding signed INT8 value.
  return total * document.tokenScales[tokenIndex]; // Restores the document token's per-vector quantization scale.
} // Ends quantizedDot.

export class SemanticRetrievalIndex { // Maintains a compact per-token vector index and applies hard allowlists before every semantic ranking step.
  private documents = new Map<string, SemanticVectorDocument>(); // Stores one compressed semantic document per authoritative memory ID.
  private revision = 0; // Tracks incremental changes independently from the lexical memory-index revision.

  get size(): number { // Reports the number of semantic document entries currently indexed.
    return this.documents.size; // Returns the map size without exposing mutable internal storage.
  } // Ends size.

  get currentRevision(): number { // Reports the latest successful semantic-index revision.
    return this.revision; // Returns the monotonic semantic revision counter.
  } // Ends currentRevision.

  upsert(input: SemanticVectorDocumentInput): SemanticVectorDocument { // Adds or replaces one memory's semantic vectors without rebuilding unrelated entries.
    if (!input.id.trim()) throw new Error('Semantic documents require a non-empty memory record ID.'); // Requires a stable memory ID so lexical and semantic ranking can be fused safely.
    if (!input.vectors.length) throw new Error(`Semantic document ${input.id} contains no token vectors.`); // Rejects empty embeddings rather than treating them as meaningful search entries.
    if (input.vectors.length > JINA_COLBERT_V2_ANDROID.recommendedDocumentTokens) throw new Error(`Semantic document ${input.id} exceeds the configured ${JINA_COLBERT_V2_ANDROID.recommendedDocumentTokens}-token mobile index limit.`); // Requires the offline chunker to keep mobile semantic entries bounded and avoids silent vector truncation.
    const mask = input.scoringMask ?? input.vectors.map(() => true); // Uses every vector only when the encoder has not supplied its authoritative scoring mask.
    if (mask.length !== input.vectors.length) throw new Error(`Semantic scoring mask length does not match vector count for ${input.id}.`); // Prevents a mismatched mask from scoring padding or dropping content tokens.
    const selected = input.vectors.filter((_, index) => mask[index]); // Retains only the tokens that the reference model encoder says contribute to late interaction.
    if (!selected.length) throw new Error(`Semantic document ${input.id} has no tokens enabled by its scoring mask.`); // Rejects documents that would otherwise receive an undefined MaxSim score.
    const normalized = selected.map((vector, index) => { assertFiniteVector(vector, JINA_COLBERT_V2_ANDROID.vectorDimension, `${input.id} token ${index}`); return normalizeVector(vector); }); // Validates and normalizes every selected vector before compression.
    const countryIds = [...new Set((input.countryIds ?? []).filter(Boolean))].sort(); // Deduplicates canonical country identities without fuzzy country-name inference.
    const packedVectors = quantizeTokenVectors(normalized); // Packs token values into contiguous signed bytes and per-token scales before persistent storage.
    const document: SemanticVectorDocument = { id: input.id, tokenVectorBytes: packedVectors.bytes, tokenScales: packedVectors.scales, centroid: new Float32Array(meanCentroid(normalized)), countryIds, episodeId: input.episodeId, locationId: input.locationId, sourceRevision: input.sourceRevision, vectorCount: normalized.length }; // Stores compact typed vectors and trusted metadata, never source text.
    this.documents.set(input.id, document); // Replaces only the matching memory's semantic entry.
    this.revision++; // Advances the semantic revision after one successful document insertion/update.
    return this.cloneDocument(document); // Returns a detached copy so callers cannot mutate internal quantized vectors.
  } // Ends upsert.

  remove(id: string): boolean { // Removes one semantic document when its source-backed memory is deleted or replaced.
    if (!this.documents.delete(id)) return false; // Leaves the revision unchanged when the semantic ID is already absent.
    this.revision++; // Records one successful semantic removal.
    return true; // Confirms that the semantic entry was deleted.
  } // Ends remove.

  sync(inputs: SemanticVectorDocumentInput[], options: { removeMissing?: boolean } = {}): { added: string[]; updated: string[]; unchanged: string[]; removed: string[]; revision: number } { // Applies a deterministic incremental vector batch and optionally removes stale entries from a complete source snapshot.
    const incomingIds = new Set<string>(); // Detects duplicate semantic IDs before mutating the index.
    for (const input of inputs) { if (incomingIds.has(input.id)) throw new Error(`Duplicate semantic document ID in sync batch: ${input.id}`); incomingIds.add(input.id); } // Validates unique source IDs before the first vector update.
    const added: string[] = []; // Collects memory IDs inserted for the first time.
    const updated: string[] = []; // Collects memory IDs whose existing vector entry was replaced.
    const unchanged: string[] = []; // Collects memory IDs that match the existing semantic revision and vector payload.
    const removed: string[] = []; // Collects stale IDs removed from a declared complete sync batch.
    for (const input of inputs) { const existed = this.documents.has(input.id); const previous = this.documents.get(input.id); const next = this.upsert(input); const same = Boolean(previous && sameSequence(previous.tokenVectorBytes, next.tokenVectorBytes) && sameSequence(previous.tokenScales, next.tokenScales) && sameSequence(previous.centroid, next.centroid) && previous.sourceRevision === next.sourceRevision && previous.countryIds.join('|') === next.countryIds.join('|') && previous.episodeId === next.episodeId && previous.locationId === next.locationId); if (same) { this.revision--; unchanged.push(input.id); } else if (existed) updated.push(input.id); else added.push(input.id); } // Compares the actual quantized vector payload and source metadata, restoring the revision counter for a true no-op update.
    if (options.removeMissing) for (const id of [...this.documents.keys()]) if (!incomingIds.has(id) && this.remove(id)) removed.push(id); // Deletes missing records only when the caller explicitly confirms the input is a full snapshot.
    return { added, updated, unchanged, removed, revision: this.revision }; // Returns a complete synchronization report for index persistence and diagnostics.
  } // Ends sync.

  search(query: SemanticQueryVectors, options: SemanticSearchOptions): SemanticSearchHit[] { // Performs a hard-filtered centroid shortlist followed by exact token-level MaxSim scoring.
    if (!(options.allowedDocumentIds instanceof Set) || options.allowedDocumentIds.size === 0) return []; // Fails closed when the host does not supply a Set produced by the authoritative privacy/lifecycle gate.
    if (!query.vectors.length) return []; // Returns no semantic results for an empty query representation.
    const queryMask = query.scoringMask ?? query.vectors.map(() => true); // Uses all query vectors only when the encoder did not provide a query scoring mask.
    if (queryMask.length !== query.vectors.length) throw new Error('Semantic query scoring mask length does not match query vector count.'); // Prevents padding or invalid query tokens from entering MaxSim.
    const normalizedQuery = query.vectors.filter((_, index) => queryMask[index]).map((vector, index) => { assertFiniteVector(vector, JINA_COLBERT_V2_ANDROID.vectorDimension, `query token ${index}`); return normalizeVector(vector); }); // Validates and normalizes only the query tokens selected by the model adapter.
    if (!normalizedQuery.length) return []; // Returns no results when the query mask removes all vectors.
    if (normalizedQuery.length > JINA_COLBERT_V2_ANDROID.maxQueryTokens) throw new Error(`Query contains ${normalizedQuery.length} scored tokens; Jina-ColBERT-v2 permits at most ${JINA_COLBERT_V2_ANDROID.maxQueryTokens}.`); // Rejects a mismatched query encoder configuration instead of silently truncating or mis-scoring vectors.
    const queryMean = meanCentroid(normalizedQuery); // Builds a single query summary vector for the inexpensive coarse candidate pass.
    const allowedCandidates: SemanticVectorDocument[] = []; // Collects authorized documents in one pass to avoid three intermediate filter arrays on memory-constrained devices.
    for (const document of this.documents.values()) { // Applies the authoritative allowlist and optional hard identity constraints before any relevance math.
      if (!options.allowedDocumentIds.has(document.id)) continue; // Preserves the privacy/lifecycle gate as the first mandatory check.
      if (options.allowedCountryIds && (document.countryIds.length === 0 ? options.requireCountryMetadata : !document.countryIds.every(countryId => options.allowedCountryIds?.has(countryId)))) continue; // Keeps exact country filtering and fail-closed metadata behavior unchanged.
      if (options.requiredEpisodeIds && (!document.episodeId || !options.requiredEpisodeIds.has(document.episodeId))) continue; // Keeps exact episode filtering unchanged.
      allowedCandidates.push(document); // Retains only documents that pass every active hard constraint.
    }
    if (!allowedCandidates.length) return []; // Avoids running semantic math when no document is authorized and geographically/event compatible.
    const prefilterK = clampInt(options.prefilterK ?? 64, 1, 512); // Bounds the expensive late-interaction stage to a manageable candidate count on mobile hardware.
    const limit = clampInt(options.limit ?? 20, 1, 100); // Caps the number of final semantic hits returned to the context planner.
    const shortlist = allowedCandidates.map(document => ({ document, coarseScore: dot(queryMean, document.centroid) })).sort((left, right) => right.coarseScore - left.coarseScore || left.document.id.localeCompare(right.document.id)).slice(0, prefilterK); // Ranks all authorized document centroids and selects only the top coarse candidates for MaxSim.
    const scored = shortlist.map(candidate => {
      const document = candidate.document; // Keeps the document reference local so the inner scoring loop avoids repeated property lookups.
      let maxSim = 0; // Accumulates ColBERT's exact sum of per-query-token maximum similarities without allocating temporary arrays.
      for (const queryToken of normalizedQuery) { // Scores each retained query token against every token in the shortlisted document.
        let tokenMaximum = Number.NEGATIVE_INFINITY; // Starts below every valid cosine-like dot product.
        for (let tokenIndex = 0; tokenIndex < document.vectorCount; tokenIndex++) { // Scans packed document token vectors without Array.from or spread allocation.
          const score = quantizedDot(queryToken, document, tokenIndex); // Computes the same quantized dot product used by the previous implementation.
          if (score > tokenMaximum) tokenMaximum = score; // Retains the maximum match for this query token.
        }
        maxSim += tokenMaximum; // Adds each query token's maximum in the same order as the previous reduce operation.
      }
      return { id: document.id, score: maxSim, coarseScore: candidate.coarseScore, vectorCount: document.vectorCount, countryIds: [...document.countryIds], episodeId: document.episodeId }; // Preserves the public hit shape and detached country metadata.
    }).sort((left, right) => right.score - left.score || right.coarseScore - left.coarseScore || left.id.localeCompare(right.id)); // Uses ColBERT's sum-of-token-wise-maximum dot products and deterministic tie-breaking for final ranking.
    return scored.slice(0, limit).map((hit, index) => ({ ...hit, rank: index + 1 })); // Returns only the final bounded ranking with one-based ranks.
  } // Ends search.

  get(id: string): SemanticVectorDocument | undefined { // Retrieves one semantic entry for diagnostics or index export.
    const document = this.documents.get(id); // Looks up the compressed document by its source memory ID.
    return document ? this.cloneDocument(document) : undefined; // Returns a deep-enough copy instead of exposing internal token arrays.
  } // Ends get.

  toBinary(): Uint8Array { // Exports a compact binary sidecar for Android so INT8 vectors are stored as bytes rather than decimal JSON arrays.
    const documents = [...this.documents.values()].sort((left, right) => left.id.localeCompare(right.id)); // Uses deterministic memory-ID order so identical indexes produce reproducible binary files.
    const header: SemanticBinarySnapshotHeader = { version: 1, modelId: JINA_COLBERT_V2_ANDROID.modelId, artifactSha256: JINA_COLBERT_V2_ANDROID.artifactSha256, vectorDimension: JINA_COLBERT_V2_ANDROID.vectorDimension, revision: this.revision, documents: documents.map(document => ({ id: document.id, countryIds: [...document.countryIds], episodeId: document.episodeId, locationId: document.locationId, sourceRevision: document.sourceRevision, vectorCount: document.vectorCount })) }; // Stores identity and provenance separately from the packed numerical payload.
    const headerBytes = new TextEncoder().encode(JSON.stringify(header)); // Encodes the small metadata header as UTF-8 without a Node-only dependency.
    const payloadLength = documents.reduce((total, document) => total + document.tokenVectorBytes.byteLength + document.tokenScales.length * 4 + document.centroid.length * 4, 0); // Calculates the exact packed payload size using one byte per vector component and four bytes per float32 value.
    const output = new Uint8Array(10 + headerBytes.length + payloadLength); // Allocates the magic/version/header prefix, metadata, and all numerical data in one buffer.
    output.set([82, 80, 77, 73], 0); // Writes the ASCII magic marker RPMI so unrelated files cannot be mistaken for semantic indexes.
    const outputView = new DataView(output.buffer); // Creates little-endian numeric writers for the portable binary container.
    outputView.setUint16(4, 1, true); // Writes binary container version one after the four-byte magic marker.
    outputView.setUint32(6, headerBytes.length, true); // Writes the UTF-8 header size so the loader can locate the vector payload.
    output.set(headerBytes, 10); // Copies the metadata header immediately after the fixed ten-byte prefix.
    let offset = 10 + headerBytes.length; // Starts the payload cursor at the first binary vector byte.
    for (const document of documents) { // Serializes each document in the same order as its metadata header entry.
      output.set(new Uint8Array(document.tokenVectorBytes.buffer, document.tokenVectorBytes.byteOffset, document.tokenVectorBytes.byteLength), offset); // Copies packed signed INT8 token bytes without expanding them into JavaScript numbers.
      offset += document.tokenVectorBytes.byteLength; // Advances past this document's token-vector byte region.
      for (const scale of document.tokenScales) { outputView.setFloat32(offset, scale, true); offset += 4; } // Writes each per-token dequantization scale as a portable little-endian float32.
      for (const value of document.centroid) { outputView.setFloat32(offset, value, true); offset += 4; } // Writes the 128-value coarse centroid as little-endian float32 values.
    } // Ends packed document serialization.
    return output; // Returns one compact binary file ready for app-private storage or transfer to Android native code.
  } // Ends toBinary.

  static fromBinary(input: Uint8Array): SemanticRetrievalIndex { // Restores the compact sidecar after validating its header, model provenance, and numerical bounds.
    if (input.length < 10 || input[0] !== 82 || input[1] !== 80 || input[2] !== 77 || input[3] !== 73) throw new Error('Semantic binary index has an invalid or truncated RPMI header.'); // Rejects files that are not this engine's binary index container.
    const inputView = new DataView(input.buffer, input.byteOffset, input.byteLength); // Reads numeric metadata safely even when the caller supplied a sliced Uint8Array.
    if (inputView.getUint16(4, true) !== 1) throw new Error(`Unsupported semantic binary index version: ${inputView.getUint16(4, true)}.`); // Rejects binary schemas that this runtime cannot restore safely.
    const headerLength = inputView.getUint32(6, true); // Reads the UTF-8 metadata header length from the fixed prefix.
    if (headerLength > input.length - 10) throw new Error('Semantic binary index header length exceeds the available file size.'); // Prevents malformed length fields from reading beyond the file boundary.
    const headerText = new TextDecoder('utf-8', { fatal: true }).decode(input.subarray(10, 10 + headerLength)); // Decodes only the header bytes and fails on invalid UTF-8 rather than corrupting IDs.
    const header = JSON.parse(headerText) as SemanticBinarySnapshotHeader; // Parses the metadata-only header before allocating each document's typed arrays.
    if (header.version !== 1 || header.modelId !== JINA_COLBERT_V2_ANDROID.modelId || header.artifactSha256 !== JINA_COLBERT_V2_ANDROID.artifactSha256 || header.vectorDimension !== JINA_COLBERT_V2_ANDROID.vectorDimension) throw new Error('Semantic binary index provenance does not match the configured Jina-ColBERT-v2 artifact.'); // Prevents mixing token vectors from different checkpoints or dimensions.
    const index = new SemanticRetrievalIndex(); // Creates an empty derived index before validating and restoring document payloads.
    let offset = 10 + headerLength; // Positions the payload cursor immediately after the metadata header.
    for (const metadata of header.documents) { // Restores every document in header order so payload bytes stay aligned with their IDs.
      if (!metadata.id.trim() || metadata.vectorCount <= 0) throw new Error('Semantic binary index contains an empty document ID or invalid token count.'); // Rejects incomplete document descriptors before reading vector data.
      const vectorByteLength = metadata.vectorCount * JINA_COLBERT_V2_ANDROID.vectorDimension; // Calculates the exact number of signed bytes required by this document.
      const scalesByteLength = metadata.vectorCount * 4; // Calculates four bytes for every per-token float32 scale.
      const centroidByteLength = JINA_COLBERT_V2_ANDROID.vectorDimension * 4; // Calculates four bytes for every dimension of the float32 centroid.
      if (offset + vectorByteLength + scalesByteLength + centroidByteLength > input.length) throw new Error(`Semantic binary index is truncated inside document ${metadata.id}.`); // Refuses a partial document rather than silently restoring incomplete token vectors.
      const tokenVectorBytes = new Int8Array(input.slice(offset, offset + vectorByteLength).buffer); // Copies the document's packed token bytes into an aligned signed INT8 typed array.
      if (tokenVectorBytes.some(value => value === -128)) throw new Error(`Semantic binary index document ${metadata.id} contains the reserved -128 quantization value.`); // Rejects invalid values because the quantizer uses the symmetric -127..127 range.
      offset += vectorByteLength; // Advances the cursor to the first float32 token scale.
      const tokenScales = new Float32Array(metadata.vectorCount); // Allocates one compact scale per token rather than an object per vector.
      for (let tokenIndex = 0; tokenIndex < metadata.vectorCount; tokenIndex++) { tokenScales[tokenIndex] = inputView.getFloat32(offset, true); offset += 4; } // Reads each scale using explicit little-endian byte order and advances the payload cursor.
      if (tokenScales.some(scale => !Number.isFinite(scale) || scale <= 0)) throw new Error(`Semantic binary index document ${metadata.id} contains an invalid float32 scale.`); // Blocks invalid scales from corrupting MaxSim comparisons.
      const centroid = new Float32Array(JINA_COLBERT_V2_ANDROID.vectorDimension); // Allocates the compact centroid used for the first-stage shortlist.
      for (let dimension = 0; dimension < centroid.length; dimension++) { centroid[dimension] = inputView.getFloat32(offset, true); offset += 4; } // Reads every centroid component with defined portable endianness.
      assertFiniteVector(centroid, JINA_COLBERT_V2_ANDROID.vectorDimension, `${metadata.id} centroid`); // Rejects NaN or infinite centroid components before inserting the document.
      index.documents.set(metadata.id, { ...metadata, tokenVectorBytes, tokenScales, centroid, countryIds: [...metadata.countryIds] }); // Restores the document's source identity and compact numerical payload.
    } // Ends binary document restoration.
    if (offset !== input.length) throw new Error('Semantic binary index contains unexpected trailing bytes.'); // Rejects file corruption or mismatched metadata that leaves unconsumed bytes.
    index.revision = header.revision; // Restores the saved index revision only after every document has passed validation.
    return index; // Returns a fully validated semantic index ready for local retrieval.
  } // Ends fromBinary.

  toJSON(): SemanticIndexSnapshot { // Exports the separate derived semantic index without embedding it into campaign-memory JSON or the original lorebook.
    return { version: 1, modelId: JINA_COLBERT_V2_ANDROID.modelId, artifactSha256: JINA_COLBERT_V2_ANDROID.artifactSha256, vectorDimension: JINA_COLBERT_V2_ANDROID.vectorDimension, revision: this.revision, documents: [...this.documents.values()].sort((left, right) => left.id.localeCompare(right.id)).map(document => ({ id: document.id, tokenVectorBytesBase64: encodeBase64(new Uint8Array(document.tokenVectorBytes.buffer, document.tokenVectorBytes.byteOffset, document.tokenVectorBytes.byteLength)), tokenScales: Array.from(document.tokenScales), centroid: Array.from(document.centroid), countryIds: [...document.countryIds], episodeId: document.episodeId, locationId: document.locationId, sourceRevision: document.sourceRevision, vectorCount: document.vectorCount })) }; // Writes compact binary vectors in Base64 plus small metadata arrays in deterministic memory-ID order.
  } // Ends toJSON.

  static fromJSON(snapshot: SemanticIndexSnapshot): SemanticRetrievalIndex { // Restores a semantic index only when its model provenance and vector shape match the pinned v4.0 configuration.
    if (snapshot.version !== JINA_COLBERT_V2_ANDROID.indexFormatVersion) throw new Error(`Unsupported semantic index version: ${snapshot.version}`); // Rejects unknown derived-index schemas rather than guessing how to read them.
    if (snapshot.modelId !== JINA_COLBERT_V2_ANDROID.modelId || snapshot.artifactSha256 !== JINA_COLBERT_V2_ANDROID.artifactSha256) throw new Error('Semantic index model provenance does not match the pinned Jina-ColBERT-v2 Android artifact.'); // Prevents vectors from one model revision being searched with another model's query vectors.
    if (snapshot.vectorDimension !== JINA_COLBERT_V2_ANDROID.vectorDimension) throw new Error('Semantic index vector dimension does not match the configured Jina-ColBERT-v2 output dimension.'); // Prevents dimension-mismatched vectors from entering the runtime index.
    const index = new SemanticRetrievalIndex(); // Creates an empty index before restoring individually validated documents.
    for (const document of snapshot.documents) { if (!document.id.trim() || document.vectorCount <= 0 || document.tokenScales.length !== document.vectorCount || document.tokenVectorBytesBase64.length === 0) throw new Error(`Semantic index document ${document.id} has invalid identity or token-vector count.`); const tokenBytes = decodeBase64(document.tokenVectorBytesBase64); const expectedByteLength = document.vectorCount * JINA_COLBERT_V2_ANDROID.vectorDimension; if (tokenBytes.length !== expectedByteLength) throw new Error(`Semantic index document ${document.id} has ${tokenBytes.length} vector bytes; expected ${expectedByteLength}.`); if (document.tokenScales.some(scale => !Number.isFinite(scale) || scale <= 0)) throw new Error(`Semantic index document ${document.id} contains invalid token scales.`); if (tokenBytes.some(value => value === 128)) throw new Error(`Semantic index document ${document.id} contains an invalid reserved INT8 value.`); assertFiniteVector(document.centroid, JINA_COLBERT_V2_ANDROID.vectorDimension, `${document.id} centroid`); index.documents.set(document.id, { id: document.id, tokenVectorBytes: new Int8Array(tokenBytes.buffer.slice(tokenBytes.byteOffset, tokenBytes.byteOffset + tokenBytes.byteLength)), tokenScales: new Float32Array(document.tokenScales), centroid: new Float32Array(document.centroid), countryIds: [...document.countryIds], episodeId: document.episodeId, locationId: document.locationId, sourceRevision: document.sourceRevision, vectorCount: document.vectorCount }); } // Decodes compact bytes and validates exact token count, model dimension, scale values, centroid values, and source metadata before restoring each document.
    index.revision = snapshot.revision; // Restores the saved revision only after every document has passed provenance and dimension checks.
    return index; // Returns a verified semantic index ready for local retrieval.
  } // Ends fromJSON.

  private cloneDocument(document: SemanticVectorDocument): SemanticVectorDocument { // Makes detached copies of all mutable typed buffers and metadata arrays.
    return { ...document, tokenVectorBytes: document.tokenVectorBytes.slice(), tokenScales: document.tokenScales.slice(), centroid: document.centroid.slice(), countryIds: [...document.countryIds] }; // Prevents external callers from mutating the stored compact vector index through returned objects.
  } // Ends cloneDocument.
} // Ends SemanticRetrievalIndex.

export function semanticTextForMemory(title: string | undefined, text: string, tags: string[] = []): string { // Defines the deterministic text fed to the offline document encoder without changing the source memory itself.
  return [title?.trim(), text, tags.length ? tags.join(' ') : ''].filter(Boolean).join('\n'); // Adds optional title/tags around the exact memory text to improve retrieval while preserving original source fields elsewhere.
} // Ends semanticTextForMemory.
