/**
 * hybridRetrieval.ts
 * ---------------------------------------------------------------------------
 * BM25F field-aware entity retrieval + Reciprocal Rank Fusion (RRF).
 *
 * BM25F ranks structured character/asset records using separate weighted fields.
 * RRF combines the existing story-memory retriever with graph/entity-expanded
 * retrieval without comparing incomparable raw scores.
 */

import type { LorebookCatalog, CharacterRecord, AssetRecord, CatalogHit } from './entityCatalog';
import type { LorebookSearch, SearchHit, SearchOptions } from './lorebookSearch';
import type { RoleplayKnowledgeGraph, GraphSearchHit } from './knowledgeGraph';
import { analyze, fold, isFunctionWord } from './lang';
import type { RoleplayQueryView } from './roleplayInput';
import { clamp01, normalizeScores, scoreHeuristic, scoreLambdaMART, validateLambdaMARTModel } from './learningToRank'; // Imports normalized feature helpers and both supported second-stage scoring methods.
import type { LambdaMARTModel, RankFeatureVector, RankFeatureWeights } from './learningToRank'; // Imports only the model and feature types so no runtime code is duplicated.

export interface BM25FFieldWeights {
  name: number;
  aliases: number;
  role: number;
  age: number;
  relationships: number;
  facts: number;
  category: number;
  owner: number;
  scope: number;
  location: number;
  operators: number;
  descriptors: number;
  evidence: number;
}

export interface BM25FOptions {
  k1?: number;
  b?: number;
  limit?: number;
  minScore?: number;
  fieldWeights?: Partial<BM25FFieldWeights>;
}

export interface BM25FHit extends CatalogHit {
  score: number;
  matchedFields: string[];
}

export interface FusedRank<T extends { id: string }> {
  id: string;
  item: T;
  rrfScore: number;
  sources: string[];
  ranks: Record<string, number>;
}

export interface HybridSearchDebug {
  bm25fHits: BM25FHit[];
  graphHits: GraphSearchHit[];
  retrievalStreams: { name: string; hits: number }[];
  fusedCandidates: number;
  expandedQueries: string[];
  /** Reports which second-stage ranker reordered the fused candidates. */
  rankingMode: 'heuristic' | 'lambdamart' | 'rrf';
  /** True only when a caller supplied and the runtime used a trained model. */
  trainedModelUsed: boolean;
}

/** Adds auditable second-stage ranking information to the existing lexical search hit. */
export interface RankedSearchHit extends SearchHit {
  ranking: { mode: 'heuristic' | 'lambdamart' | 'rrf'; score: number; features: RankFeatureVector }; // Exposes why this result received its final second-stage score.
}

/** Options for hybrid retrieval; these are ranking controls, not knowledge permissions. */
export interface HybridSearchOptions extends SearchOptions {
  graph?: RoleplayKnowledgeGraph;
  rrfK?: number;
  rrfLimit?: number;
  /** Number of fused candidates scored by the expensive second-stage ranker; defaults to twice the requested result count. */
  rerankPool?: number;
  queryViews?: RoleplayQueryView[];
  rankerMode?: 'heuristic' | 'lambdamart' | 'rrf'; // Selects a working baseline, a supplied trained model, or the original RRF order.
  rankerModel?: LambdaMARTModel; // Supplies a previously trained model; the app must load it through deserializeLambdaMARTModel().
  rankerWeights?: RankFeatureWeights; // Overrides baseline feature weights when heuristic mode is active.
}

export interface HybridSearchResult {
  hits: RankedSearchHit[];
  entities: BM25FHit[];
  graph: GraphSearchHit[];
  debug: HybridSearchDebug;
}

const DEFAULT_FIELD_WEIGHTS: BM25FFieldWeights = {
  name: 4.2,
  aliases: 3.6,
  role: 2.7,
  age: 0.8,
  relationships: 3.0,
  facts: 1.35,
  category: 1.0,
  owner: 3.8,
  scope: 2.4,
  location: 3.0,
  operators: 1.6,
  descriptors: 1.8,
  evidence: 0.45,
};

interface FieldDoc {
  id: string;
  kind: 'character' | 'asset';
  name: string;
  original: CharacterRecord | AssetRecord;
  fields: Record<string, string>;
}

function terms(s: string): string[] {
  const out: string[] = [];
  for (const t of analyze(s)) {
    out.push(t.s, ...t.v);
  }
  return out.filter(Boolean).filter(t => !isFunctionWord(fold(t)));
}

function toDocs(catalog: LorebookCatalog): FieldDoc[] {
  const docs: FieldDoc[] = [];
  for (const c of catalog.characters) {
    docs.push({
      id: c.id, kind: 'character', name: c.name, original: c,
      fields: {
        name: c.name,
        aliases: c.aliases.join(' '),
        role: c.role ?? '',
        age: c.age ?? '',
        relationships: c.relationships.join(' '),
        facts: c.facts.join(' '),
        evidence: c.source,
      },
    });
  }
  for (const a of catalog.assets) {
    docs.push({
      id: a.id, kind: 'asset', name: a.name, original: a,
      fields: {
        name: `${a.name} ${a.normalizedName}`,
        aliases: a.normalizedName,
        category: a.category,
        owner: a.ownerName ?? '',
        scope: a.scope,
        location: a.locationName ?? '',
        operators: a.operators.join(' '),
        descriptors: a.descriptors.join(' '),
        evidence: a.evidence.join(' '),
      },
    });
  }
  return docs;
}

/**
 * Fielded BM25F score. Each field gets its own length normalization, then its
 * weighted term frequencies are combined before BM25 saturation.
 */
export function searchCatalogBM25F(
  catalog: LorebookCatalog,
  query: string,
  options: BM25FOptions = {},
): BM25FHit[] {
  const docs = toDocs(catalog);
  if (!docs.length) return [];
  const qTerms = [...new Set(terms(query).map(fold).filter(t => t.length > 1))];
  if (!qTerms.length) return [];
  const k1 = Math.max(0.1, options.k1 ?? 1.2);
  const b = Math.min(1, Math.max(0, options.b ?? 0.75));
  const fw = { ...DEFAULT_FIELD_WEIGHTS, ...(options.fieldWeights ?? {}) };
  const fieldNames = [...new Set(docs.flatMap(d => Object.keys(d.fields)))];
  // Build term-frequency maps once. The array-based path rescanned every
  // token list for each query term during document-frequency and score passes.
  const fieldFrequencies: Map<string, Map<string, number>>[] = [];
  const fieldLengths: Map<string, number>[] = [];
  for (const doc of docs) {
    const frequencies = new Map<string, Map<string, number>>();
    const lengths = new Map<string, number>();
    for (const field of fieldNames) {
      const tokens = terms(doc.fields[field] ?? '').map(fold);
      const counts = new Map<string, number>();
      for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
      frequencies.set(field, counts);
      lengths.set(field, tokens.length);
    }
    fieldFrequencies.push(frequencies);
    fieldLengths.push(lengths);
  }
  const avgLen = new Map<string, number>();
  for (const field of fieldNames) {
    let total = 0;
    for (const lengths of fieldLengths) total += lengths.get(field) ?? 0;
    avgLen.set(field, total / Math.max(1, docs.length));
  }
  const df = new Map<string, number>();
  for (const term of qTerms) {
    let n = 0;
    for (const document of fieldFrequencies) {
      if (fieldNames.some(field => document.get(field)?.has(term))) n++;
    }
    df.set(term, n);
  }
  const scored: BM25FHit[] = [];
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    const fieldTerms = fieldFrequencies[i];
    const lengths = fieldLengths[i];
    let score = 0;
    const matched = new Set<string>();
    const reasons: string[] = [];
    for (const term of qTerms) {
      let tfw = 0;
      for (const f of fieldNames) {
        const tf = fieldTerms.get(f)?.get(term) ?? 0;
        if (!tf) continue;
        const avg = avgLen.get(f) || 1;
        const normLen = 1 - b + b * ((lengths.get(f) ?? 0) / avg);
        const weight = (fw as any)[f] ?? 0.5;
        tfw += weight * tf / Math.max(0.25, normLen);
        matched.add(f);
      }
      if (tfw > 0) {
        const n = df.get(term) ?? 0;
        const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
        score += idf * ((tfw * (k1 + 1)) / (tfw + k1));
      }
    }
    if (!score) continue;
    for (const field of matched) reasons.push(`field:${field}`);
    // Exact phrase boost is deliberately modest; it cannot override a clear owner mismatch.
    const foldedQuery = fold(query);
    const phraseText = Object.values(d.fields).map(fold).join(' | ');
    if (foldedQuery.length >= 3 && phraseText.includes(foldedQuery)) score *= 1.12;
    const original = d.original;
    const hit: BM25FHit = {
      kind: d.kind,
      id: d.id,
      name: d.name,
      score,
      matchedFields: [...matched],
      reason: reasons,
    };
    if (d.kind === 'asset') {
      const a = original as AssetRecord;
      if (a.ownerName) hit.reason.push(`owner:${a.ownerName}`);
      hit.reason.push(`scope:${a.scope}`);
      if (a.locationName) hit.reason.push(`location:${a.locationName}`);
    }
    scored.push(hit);
  }
  const max = Math.max(1e-9, ...scored.map(h => h.score));
  const minScore = options.minScore ?? 0;
  for (const h of scored) h.score /= max;
  return scored.filter(h => h.score >= minScore)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, options.limit ?? 40));
}

/**
 * Rank-based fusion. The same document appearing near the top in independent
 * streams receives a stronger score; original raw scores are never compared.
 */
export function reciprocalRankFusion<T extends { id: string }>(
  streams: { name: string; items: T[]; weight?: number }[],
  k = 60,
): FusedRank<T>[] {
  const merged = new Map<string, FusedRank<T>>();
  const bestRankById = new Map<string, number>(); // Tracks the earliest representation without allocating Object.values() for every duplicate.
  for (const stream of streams) {
    const weight = stream.weight ?? 1;
    const seen = new Set<string>();
    stream.items.forEach((item, index) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);
      const rank = index + 1;
      const old = merged.get(item.id);
      const contribution = weight / (k + rank);
      if (!old) {
        merged.set(item.id, {
          id: item.id, item, rrfScore: contribution,
          sources: [stream.name], ranks: { [stream.name]: rank },
        });
        bestRankById.set(item.id, rank);
      } else {
        const previousBest = bestRankById.get(item.id) ?? Infinity;
        old.rrfScore += contribution;
        old.sources.push(stream.name);
        old.ranks[stream.name] = rank;
        // Keep the item from its earliest-ranked representation.
        if (rank < previousBest) {
          old.item = item;
          bestRankById.set(item.id, rank);
        }
      }
    });
  }
  return [...merged.values()].sort((a, b) => b.rrfScore - a.rrfScore || a.id.localeCompare(b.id));
}

/** Normalizes text only for safe feature matching; it never changes the stored lorebook text. */
function normalizedPhrase(value: string): string { // Normalizes only a temporary comparison string; the original chunk is never rewritten.
  return fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); // Folds case and punctuation so Indonesian/English names can be compared consistently.
}

/** Returns true only when a complete normalized phrase occurs in pre-normalized candidate text. */
function containsNormalizedPhrase(normalizedText: string, phrase: string): boolean {
  const needle = normalizedPhrase(phrase);
  return needle.length > 1 && (` ${normalizedText} `).includes(` ${needle} `);
}

interface RankFeatureContext {
  entityCandidates: string[];
  graphCandidates: string[];
  queryPhrases: string[];
}

/** Builds candidate-independent evidence once per query, not once per reranked hit. */
function createRankFeatureContext(query: string, entities: BM25FHit[], graphHits: GraphSearchHit[], catalog: LorebookCatalog | undefined): RankFeatureContext {
  const characterMap = new Map((catalog?.characters ?? []).map(character => [character.id, character]));
  const assetMap = new Map((catalog?.assets ?? []).map(asset => [asset.id, asset]));
  const entityCandidates = entities.slice(0, 10).flatMap(entity => {
    if (entity.kind === 'character') {
      const character = characterMap.get(entity.id);
      return [entity.name, ...(character?.aliases ?? [])];
    }
    const asset = assetMap.get(entity.id);
    return [entity.name, asset?.normalizedName ?? '', asset?.ownerName ?? '', asset?.locationName ?? '', ...(asset?.operators ?? [])];
  }).filter(Boolean);
  return {
    entityCandidates,
    graphCandidates: graphHits.slice(0, 12).map(result => result.label).filter(Boolean),
    queryPhrases: [query, ...query.split(/[.!?;\\n]+/u)].map(normalizedPhrase).filter(value => value.length >= 4),
  };
}

/** Builds the evidence vector used by both the baseline ranker and LambdaMART. */
function makeRankFeatures(hit: SearchHit, rrfScore: number, chunkText: string, context: RankFeatureContext, chunkKind?: string): RankFeatureVector {
  // Normalize each candidate only once, then reuse it for all phrase evidence.
  const normalizedChunkText = normalizedPhrase(chunkText);
  const entityMentions = context.entityCandidates.filter(name => containsNormalizedPhrase(normalizedChunkText, name));
  const graphMentions = context.graphCandidates.filter(label => containsNormalizedPhrase(normalizedChunkText, label));
  const exactQueryPhrase = context.queryPhrases.some(phrase => containsNormalizedPhrase(normalizedChunkText, phrase));
  const kindPrior = chunkKind === 'pinned' ? 1 : chunkKind === 'summary' ? 0.65 : chunkKind === 'entry' ? 0.55 : 0.5; // Uses a mild prior for known chunk kinds and a neutral value for unknown kinds.
  return { // Returns one complete, normalized feature vector for ranking and later supervised training.
    rrf: clamp01(rrfScore), // Measures agreement from independent retrieval streams after per-query normalization.
    lexical: clamp01(hit.features.lex), // Preserves the existing keyword relevance signal.
    semantic: clamp01(hit.features.vec), // Preserves the optional precomputed embedding similarity signal.
    entity: clamp01(hit.features.ent), // Preserves entity-token evidence from the existing search engine.
    keyMatch: clamp01(hit.features.key), // Rewards explicitly configured lorebook trigger keys.
    phrase: clamp01(hit.features.phrase), // Rewards phrase-level matching from the first-stage retriever.
    proximity: clamp01(hit.features.prox), // Rewards query terms that appear close together in the candidate chunk.
    scenePlace: clamp01(hit.features.place), // Rewards a match to the current scene or explicitly requested location.
    temporalProximity: clamp01(Math.max(hit.features.tprox, hit.features.age)), // Rewards time-relevant memories using the stronger existing temporal signal.
    recency: clamp01(hit.features.rec), // Keeps a small recency signal for otherwise similar memories.
    futurePenalty: clamp01(hit.features.future), // Marks events after the current story time so the signed weight can demote them.
    facetAgreement: clamp01(Math.max(0, (hit.fusion?.sources.length ?? 1) - 1) / 3), // Rewards support from multiple independent action/dialogue/search streams.
    structuredEntity: clamp01(context.entityCandidates.length ? entityMentions.length / Math.min(4, context.entityCandidates.length) : 0), // Measures explicit mentions of BM25F-resolved characters and assets.
    graphEvidence: clamp01(context.graphCandidates.length ? graphMentions.length / Math.min(4, context.graphCandidates.length) : 0), // Measures explicit mentions of graph results without granting any new permissions.
    freshness: clamp01(1 - hit.features.cont), // Reduces repeated use of a memory that already appeared recently.
    kindPrior: kindPrior, // Applies only a mild content-kind prior and stays neutral for unknown chunk kinds.
    exactQueryPhrase: exactQueryPhrase ? 1 : 0, // Records whether a complete query phrase occurs in the chunk text.
  }; // Ends the feature vector returned to the ranker.
}

/**
 * Existing lexical/vector/time/place retriever + BM25F and graph query expansion.
 * RRF fuses candidate ranks. The graph is used for query expansion, never to
 * grant character knowledge; knowledge permissions are a separate gate.
 */
export function searchRoleplayHybrid(
  engine: LorebookSearch,
  catalog: LorebookCatalog | undefined,
  query: string,
  options: HybridSearchOptions = {},
): HybridSearchResult {
  const limit = options.rrfLimit ?? options.limit ?? 60;
  const pool = Math.max(options.pool ?? 150, limit * 2);
  const directOptions: SearchOptions = { ...options, limit: pool, pool };
  const expansionOptions: SearchOptions = { ...directOptions, debug: undefined };
  const direct = engine.search(query, directOptions);
  const streams: { name: string; items: SearchHit[]; weight?: number }[] = [
    { name: 'hybrid-direct', items: direct, weight: 1.15 },
  ];

  // Each explicit roleplay channel gets an independent retrieval pass. RRF
  // rewards memories supported by both the full turn and its action/dialogue
  // facet, while avoiding raw-score comparisons between unlike query forms.
  const seenViews = new Set<string>([fold(query)]);
  for (const view of options.queryViews ?? []) {
    const viewQuery = view.query.trim();
    const key = fold(viewQuery);
    if (!key || seenViews.has(key)) continue;
    seenViews.add(key);
    const viewHits = engine.search(viewQuery, {
      ...directOptions,
      vector: undefined,
      session: false,
    });
    streams.push({ name: `roleplay-${view.name}`, items: viewHits, weight: view.weight });
  }

  const structuredQuery = [query, ...(options.queryViews ?? []).map(v => v.query)].join(' ');
  const entities = catalog ? searchCatalogBM25F(catalog, structuredQuery, { limit: 16 }) : []; 
  const graph = options.graph?.searchGraph(structuredQuery, 24) ?? [];
  const expansionTerms: string[] = [];
  for (const h of entities.slice(0, 4)) expansionTerms.push(h.name);
  const graphExpansion = options.graph?.expandQuery(structuredQuery, 10);
  if (graphExpansion) expansionTerms.push(...graphExpansion.terms);
  const uniqueExpansion = [...new Set(expansionTerms.map(x => x.trim()).filter(Boolean))]
    .filter(x => !fold(query).includes(fold(x)))
    .slice(0, 8);

  const expandedQueries: string[] = [];
  if (uniqueExpansion.length) {
    const q1 = `${query} ${uniqueExpansion.slice(0, 4).join(' ')}`.trim();
    expandedQueries.push(q1);
    if (uniqueExpansion.length > 4) expandedQueries.push(`${query} ${uniqueExpansion.slice(4).join(' ')}`.trim());
  }
  for (let i = 0; i < expandedQueries.length; i++) {
    const expanded = engine.search(expandedQueries[i], {
      ...expansionOptions,
      vector: undefined,
      session: false,
    });
    streams.push({ name: `entity-expanded-${i + 1}`, items: expanded, weight: 0.78 });
  }

  if (!expandedQueries.length && options.vector?.length) {
    // The direct engine already fuses vectors internally. Avoid a duplicate stream.
  }
  const rerankPool = Math.max(limit, options.rerankPool ?? limit * 2); // Keeps a wider candidate pool for reranking without forcing every result into expensive feature extraction.
  const fused = reciprocalRankFusion(streams, options.rrfK ?? 60).slice(0, rerankPool); // Fuses independent streams, then retains the best candidates for the second stage.
  const normalizedRrf = normalizeScores(fused.map(row => row.rrfScore)); // Converts RRF to a per-query zero-to-one feature for consistent model input.
  const rankFeatureContext = createRankFeatureContext(structuredQuery, entities, graph, catalog); // Builds aliases, graph labels, and query phrases once for the rerank batch.
  const mode = options.rankerMode ?? 'heuristic'; // Uses the ready-to-run baseline unless the app explicitly selects another method.
  if (mode === 'lambdamart' && !options.rankerModel) throw new Error('rankerMode="lambdamart" requires a validated rankerModel; train one offline or use rankerMode="heuristic".'); // Refuses to imply a trained model exists when the caller has not supplied one.
  if (mode === 'lambdamart' && options.rankerModel) validateLambdaMARTModel(options.rankerModel); // Validates the supplied model once per search before any candidate is scored.
  const hits: RankedSearchHit[] = fused.map((row, index) => { // Builds features and final scores for every fused candidate.
    const baseHit: SearchHit = { // Reconstructs the common SearchHit shape before adding ranking diagnostics.
      ...row.item, // Preserves the original lexical/time/place retrieval features.
      score: row.rrfScore, // Stores the fusion score as the input score before second-stage ranking.
      fusion: { rrfScore: row.rrfScore, sources: row.sources.slice(), ranks: { ...row.ranks } }, // Keeps stream provenance for debugging and training analysis.
    }; // Ends the base SearchHit object.
    const chunk = engine.getChunk(row.id); // Reads the indexed chunk only after the earlier candidate permission filter has allowed it.
    const features = makeRankFeatures(baseHit, normalizedRrf[index] ?? 0, chunk?.text ?? '', rankFeatureContext, chunk?.kind); // Reuses query-level evidence and normalizes this permitted chunk once.
    const rankScore = mode === 'rrf' // Preserves the original fusion order when the caller explicitly disables second-stage scoring.
      ? row.rrfScore // Uses the original reciprocal-rank-fusion score in RRF-only mode.
      : mode === 'lambdamart' // Checks whether the app supplied an offline-trained learning-to-rank model.
        ? scoreLambdaMART(options.rankerModel as LambdaMARTModel, features) // Applies the trained tree ensemble when LambdaMART mode is selected.
        : scoreHeuristic(features, options.rankerWeights); // Uses the readable default feature weights when no trained model is selected.
    return { ...baseHit, score: rankScore, ranking: { mode, score: rankScore, features } }; // Returns the original hit plus final score and feature provenance.
  }); // Finishes scoring every fused candidate.
  hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)); // Sorts by second-stage score with a stable ID tie-breaker.
  hits.length = Math.min(limit, hits.length); // Returns only the requested number of final results to the context planner.
  return {
    hits,
    entities,
    graph,
    debug: {
      bm25fHits: entities,
      graphHits: graph,
      retrievalStreams: streams.map(s => ({ name: s.name, hits: s.items.length })),
      fusedCandidates: fused.length,
      expandedQueries,
      rankingMode: mode,
      trainedModelUsed: mode === 'lambdamart' && !!options.rankerModel,
    },
  };
}
