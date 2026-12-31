/** Optional dense retrieval contracts for native on-device embedding and cross-encoder reranking. */
export interface DenseEmbeddingProvider {
  embedQuery(text: string): Promise<number[]>;
  embedDocument(text: string): Promise<number[]>;
}

export interface CrossEncoderReranker {
  score(query: string, document: string): Promise<number>;
}

export interface DenseMemoryDocument {
  id: string;
  title?: string;
  text: string;
  sourceRevision?: string;
}

export interface DenseSearchHit {
  id: string;
  cosineScore: number;
  rerankerScore?: number;
  rank: number;
}

function normalized(vector: number[], dimension: number, label: string): Float32Array {
  if (vector.length !== dimension) throw new Error(`${label} has ${vector.length} dimensions; expected ${dimension}.`);
  let norm = 0;
  for (const value of vector) {
    if (!Number.isFinite(value)) throw new Error(`${label} contains a non-finite value.`);
    norm += value * value;
  }
  if (norm <= 0) throw new Error(`${label} has zero magnitude.`);
  const scale = 1 / Math.sqrt(norm);
  return Float32Array.from(vector, value => value * scale);
}

function cosine(left: Float32Array, right: Float32Array): number {
  let score = 0;
  for (let index = 0; index < left.length; index++) score += left[index] * right[index];
  return score;
}

/** Separate, disposable vector sidecar. It never mutates lorebook source records. */
export interface DenseSemanticSnapshot { version: 1; dimension: number; documents: Array<{ id: string; vector: number[]; sourceRevision?: string }>; }

export class DenseSemanticIndex {
  private readonly vectors = new Map<string, { vector: Float32Array; sourceRevision?: string }>();

  constructor(readonly dimension = 768) {
    if (!Number.isInteger(dimension) || dimension < 1) throw new Error('Embedding dimension must be a positive integer.');
  }

  upsert(id: string, vector: number[], sourceRevision?: string): void {
    if (!id.trim()) throw new Error('Dense semantic document ID is required.');
    this.vectors.set(id, { vector: normalized(vector, this.dimension, `Document ${id}`), sourceRevision });
  }

  has(id: string): boolean { return this.vectors.has(id); }

  toJSON(): DenseSemanticSnapshot {
    return { version: 1, dimension: this.dimension, documents: [...this.vectors.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, entry]) => ({ id, vector: Array.from(entry.vector), sourceRevision: entry.sourceRevision })) };
  }

  static fromJSON(snapshot: DenseSemanticSnapshot): DenseSemanticIndex {
    if (snapshot.version !== 1 || !Array.isArray(snapshot.documents)) throw new Error('Unsupported dense semantic snapshot.');
    const index = new DenseSemanticIndex(snapshot.dimension);
    for (const document of snapshot.documents) index.upsert(document.id, document.vector, document.sourceRevision);
    return index;
  }

  remove(id: string): boolean {
    return this.vectors.delete(id);
  }

  removeMany(ids: Iterable<string>): string[] {
    const removed: string[] = [];
    for (const id of ids) if (this.vectors.delete(id)) removed.push(id);
    return removed;
  }

  search(queryVector: number[], allowedDocumentIds: ReadonlySet<string>, limit = 64): Array<{ id: string; score: number }> {
    if (!(allowedDocumentIds instanceof Set) || allowedDocumentIds.size === 0) return [];
    const query = normalized(queryVector, this.dimension, 'Query embedding');
    const boundedLimit = Math.max(1, Math.min(512, Math.floor(limit) || 64));
    return [...this.vectors.entries()]
      .filter(([id]) => allowedDocumentIds.has(id))
      .map(([id, entry]) => ({ id, score: cosine(query, entry.vector) }))
      .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
      .slice(0, boundedLimit);
  }

  get size(): number {
    return this.vectors.size;
  }

  getSourceRevision(id: string): string | undefined {
    return this.vectors.get(id)?.sourceRevision;
  }
}

/** EmbeddingGemma 2 uses asymmetric task prefixes; keep them centralized and identical on index/query paths. */
export function embeddingGemmaDocumentInput(title: string | undefined, text: string): string {
  const cleanText = text.trim();
  const cleanTitle = title?.trim();
  return cleanTitle
    ? `title: ${cleanTitle} | text: ${cleanText}`
    : `title: none | text: ${cleanText}`;
}

export function embeddingGemmaQueryInput(query: string): string {
  return `task: search result | query: ${query.trim()}`;
}

export interface OnDeviceRetrievalOptions {
  allowedDocumentIds: ReadonlySet<string>;
  candidateLimit?: number;
  resultLimit?: number;
}

export class OnDeviceDenseRetrieval {
  constructor(
    readonly index: DenseSemanticIndex,
    private readonly embeddings: DenseEmbeddingProvider,
    private readonly reranker?: CrossEncoderReranker,
  ) {}

  async indexDocument(document: DenseMemoryDocument): Promise<void> {
    const vector = await this.embeddings.embedDocument(embeddingGemmaDocumentInput(document.title, document.text));
    this.index.upsert(document.id, vector, document.sourceRevision);
  }

  async indexDocuments(documents: DenseMemoryDocument[]): Promise<{ indexed: string[]; failed: Array<{ id: string; message: string }> }> {
    const indexed: string[] = [];
    const failed: Array<{ id: string; message: string }> = [];
    for (const document of documents) {
      try {
        await this.indexDocument(document);
        indexed.push(document.id);
      } catch (error) {
        failed.push({ id: document.id, message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { indexed, failed };
  }

  async search(
    query: string,
    documentsById: ReadonlyMap<string, DenseMemoryDocument>,
    options: OnDeviceRetrievalOptions,
  ): Promise<DenseSearchHit[]> {
    const queryVector = await this.embeddings.embedQuery(embeddingGemmaQueryInput(query));
    const candidates = this.index.search(queryVector, options.allowedDocumentIds, options.candidateLimit ?? 64);
    const present = candidates.flatMap(candidate => {
      const document = documentsById.get(candidate.id);
      return document ? [{ ...candidate, document }] : [];
    });
    if (!this.reranker || present.length < 2) {
      return present.slice(0, options.resultLimit ?? 20).map((item, index) => ({
        id: item.id, cosineScore: item.score, rank: index + 1,
      }));
    }
    const reranked = [];
    for (const candidate of present) {
      const rerankerScore = await this.reranker.score(query, candidate.document.text);
      if (!Number.isFinite(rerankerScore) || rerankerScore < 0 || rerankerScore > 1) {
        throw new Error(`Reranker returned an invalid probability for ${candidate.id}.`);
      }
      reranked.push({ id: candidate.id, cosineScore: candidate.score, rerankerScore });
    }
    return reranked
      .sort((left, right) => right.rerankerScore - left.rerankerScore || right.cosineScore - left.cosineScore || left.id.localeCompare(right.id))
      .slice(0, options.resultLimit ?? 20)
      .map((item, index) => ({ ...item, rank: index + 1 }));
  }
}
