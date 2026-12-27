/** v4.0 semantic fusion: combines lexical and ColBERT result lists by reciprocal rank without comparing incompatible raw score scales. */ // Explains why fusion uses rank positions rather than directly adding BM25 and MaxSim numeric scores.

export interface RankedSourceHit { // Defines the minimum hit shape accepted from any independent retriever.
  id: string; // Identifies the stable source memory shared by lexical and semantic indexes.
  score: number; // Retains the source-specific score for diagnostics without using it directly in RRF.
} // Ends RankedSourceHit.

export interface FusedSemanticHit { // Defines one fused candidate and the retrieval sources that contributed to its rank.
  id: string; // Identifies the canonical memory record selected by the fused retrievers.
  rrfScore: number; // Stores the weighted reciprocal-rank-fusion score used for deterministic ordering.
  sources: string[]; // Lists the retrievers that returned this memory ID.
  ranks: Record<string, number>; // Stores the one-based rank contributed by each source retriever.
  sourceScores: Record<string, number>; // Stores original source scores only for diagnostics and learning-to-rank features.
} // Ends FusedSemanticHit.

export interface RankFusionInput { // Defines independent candidate lists and their optional source weights.
  source: string; // Names one retriever, such as bm25f or colbert.
  hits: RankedSourceHit[]; // Supplies the result order from that retriever.
  weight?: number; // Controls this source's reciprocal-rank contribution, defaulting to equal weight.
} // Ends RankFusionInput.

export function reciprocalRankFuseSources(inputs: RankFusionInput[], constant = 60): FusedSemanticHit[] { // Merges retrievers with a standard rank-based formula and stable ID ordering.
  if (!Number.isFinite(constant) || constant <= 0) throw new Error('RRF constant must be a positive finite number.'); // Rejects invalid smoothing constants that could destabilize fusion scores.
  const combined = new Map<string, FusedSemanticHit>(); // Collects one fused record per canonical memory ID.
  for (const input of inputs) { // Processes source lists in the explicit order supplied by the host application.
    if (!input.source.trim()) throw new Error('Every rank-fusion source requires a non-empty name.'); // Requires a stable source label for diagnostics and training features.
    const weight = Number.isFinite(input.weight) && (input.weight ?? 0) >= 0 ? input.weight ?? 1 : 1; // Uses a non-negative weight and falls back to equal influence for missing or malformed values.
    const sourceSeen = new Set<string>(); // Prevents duplicate IDs inside one source list from receiving multiple rank contributions.
    input.hits.forEach((hit, index) => { // Uses the result's original one-based position rather than its incomparable raw score.
      if (sourceSeen.has(hit.id)) return; // Ignores repeated candidate IDs within one retriever list.
      sourceSeen.add(hit.id); // Marks the stable memory ID as already represented by this source.
      const rank = index + 1; // Converts the zero-based array index into the standard one-based RRF rank.
      const existing = combined.get(hit.id) ?? { id: hit.id, rrfScore: 0, sources: [], ranks: {}, sourceScores: {} }; // Creates or retrieves the shared fusion accumulator.
      existing.rrfScore += weight / (constant + rank); // Adds this source's weighted reciprocal-rank contribution.
      existing.sources.push(input.source); // Records that the named retriever contributed this candidate.
      existing.ranks[input.source] = rank; // Preserves the source-specific rank for diagnostics and LambdaMART features.
      existing.sourceScores[input.source] = hit.score; // Preserves the raw retrieval score without mixing score scales.
      combined.set(hit.id, existing); // Stores the updated fused candidate under its exact memory ID.
    }); // Ends one source's result processing.
  } // Ends source-list fusion.
  return [...combined.values()].sort((left, right) => right.rrfScore - left.rrfScore || left.id.localeCompare(right.id)); // Returns stable descending fused ranks with canonical ID as a deterministic tie-break.
} // Ends reciprocalRankFuseSources.
