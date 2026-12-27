/** v4.0 semantic evaluation: computes standard ranked-retrieval metrics from manually labelled query-to-memory relevance judgments. */ // Explains that semantic quality must be measured on reviewed roleplay examples rather than inferred from model size or language coverage.

export interface SemanticJudgedQuery { // Defines one retrieval query and its human relevance labels.
  queryId: string; // Identifies the query independently from text so evaluation splits can be grouped by episode.
  relevantGrades: Record<string, number>; // Maps memory IDs to graded relevance values where zero means not relevant and higher values mean stronger relevance.
  retrievedIds: string[]; // Stores the ordered candidate IDs returned by the system under test.
  episodeGroupId?: string; // Groups related query variants so train/test splitting can keep the same episode in one partition.
} // Ends SemanticJudgedQuery.

export interface SemanticQueryMetrics { // Reports the standard ranked-retrieval metrics for one query.
  queryId: string; // Preserves the evaluated query identity.
  precisionAtK: number; // Reports the fraction of top-k retrieved IDs with positive relevance.
  recallAtK: number; // Reports the fraction of all labelled relevant IDs retrieved in the top-k results.
  reciprocalRank: number; // Reports the reciprocal rank of the first positively relevant result.
  ndcgAtK: number; // Reports normalized discounted cumulative gain using the supplied graded relevance labels.
} // Ends SemanticQueryMetrics.

export interface SemanticEvaluationReport { // Summarizes per-query and mean retrieval quality for one evaluation collection.
  k: number; // Stores the cutoff used for Precision, Recall, and NDCG.
  queryCount: number; // Reports the number of labelled queries included in the evaluation.
  meanPrecisionAtK: number; // Reports macro-average precision at the selected cutoff.
  meanRecallAtK: number; // Reports macro-average recall at the selected cutoff.
  meanMrr: number; // Reports macro-average reciprocal rank of the first relevant hit.
  meanNdcgAtK: number; // Reports macro-average normalized discounted cumulative gain.
  perQuery: SemanticQueryMetrics[]; // Retains query-level diagnostics so weak categories can be investigated.
} // Ends SemanticEvaluationReport.

function dcg(grades: number[]): number { // Calculates discounted cumulative gain for a list of graded relevance values.
  return grades.reduce((total, grade, index) => total + (Math.pow(2, Math.max(0, grade)) - 1) / Math.log2(index + 2), 0); // Applies exponential gain and logarithmic rank discount at each zero-based position.
} // Ends dcg.

export function evaluateSemanticRetrieval(queries: SemanticJudgedQuery[], k = 10): SemanticEvaluationReport { // Computes the retrieval metrics used to compare BM25F, ColBERT, fusion, and learned reranking.
  if (!Number.isInteger(k) || k <= 0) throw new Error('Evaluation cutoff k must be a positive integer.'); // Requires a meaningful top-k cutoff before metric calculation.
  const perQuery = queries.map(query => { // Computes one independent metric row for each reviewed query.
    const relevantIds = Object.entries(query.relevantGrades).filter(([, grade]) => grade > 0).map(([id]) => id); // Defines positive relevance using only explicit human labels.
    const topIds = query.retrievedIds.slice(0, k); // Restricts all cutoff metrics to the requested top-k result window.
    const topGrades = topIds.map(id => Math.max(0, query.relevantGrades[id] ?? 0)); // Looks up graded relevance and treats unlabelled retrievals as zero only within this evaluation calculation.
    const relevantRetrieved = topGrades.filter(grade => grade > 0).length; // Counts the positively relevant results in the top-k list.
    const firstRelevantIndex = topGrades.findIndex(grade => grade > 0); // Locates the first positive relevance judgment in the ranked result list.
    const idealGrades = Object.values(query.relevantGrades).filter(grade => grade > 0).sort((left, right) => right - left).slice(0, k); // Builds the ideal descending graded-relevance list for NDCG normalization.
    const idealDcg = dcg(idealGrades); // Calculates the maximum attainable discounted gain for this query and cutoff.
    return { queryId: query.queryId, precisionAtK: topIds.length ? relevantRetrieved / topIds.length : 0, recallAtK: relevantIds.length ? relevantRetrieved / relevantIds.length : 0, reciprocalRank: firstRelevantIndex >= 0 ? 1 / (firstRelevantIndex + 1) : 0, ndcgAtK: idealDcg > 0 ? dcg(topGrades) / idealDcg : 0 }; // Returns all metrics without inventing labels for the production memory corpus.
  }); // Ends per-query metric calculation.
  const mean = (selector: (metric: SemanticQueryMetrics) => number): number => perQuery.length ? perQuery.reduce((sum, metric) => sum + selector(metric), 0) / perQuery.length : 0; // Computes macro-averages while safely returning zero for an empty labelled set.
  return { k, queryCount: perQuery.length, meanPrecisionAtK: mean(metric => metric.precisionAtK), meanRecallAtK: mean(metric => metric.recallAtK), meanMrr: mean(metric => metric.reciprocalRank), meanNdcgAtK: mean(metric => metric.ndcgAtK), perQuery }; // Returns aggregate and per-query metrics for the benchmark report.
} // Ends evaluateSemanticRetrieval.

export function splitJudgmentsByEpisode<T extends { queryId: string; episodeGroupId?: string }>(items: T[], validationRatio = 0.2): { train: T[]; validation: T[] } { // Splits labels by episode groups so alternate phrasings of one event cannot leak across train and validation.
  if (validationRatio <= 0 || validationRatio >= 1) throw new Error('Validation ratio must be between zero and one.'); // Requires both partitions to receive at least one group when enough examples exist.
  const groups = new Map<string, T[]>(); // Collects all queries derived from the same episode into one indivisible group.
  for (const item of items) { const groupId = item.episodeGroupId ?? item.queryId; const group = groups.get(groupId) ?? []; group.push(item); groups.set(groupId, group); } // Uses the episode ID where available and otherwise treats each query as its own group.
  const orderedGroups = [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)); // Sorts group IDs deterministically so repeated runs produce the same split.
  const validationCount = orderedGroups.length > 1 ? Math.max(1, Math.min(orderedGroups.length - 1, Math.round(orderedGroups.length * validationRatio))) : 0; // Keeps one group in training and one in validation whenever at least two groups exist.
  const validationIds = new Set(orderedGroups.slice(0, validationCount).map(([id]) => id)); // Selects stable validation groups without splitting paraphrases from the same episode.
  return { train: items.filter(item => !validationIds.has(item.episodeGroupId ?? item.queryId)), validation: items.filter(item => validationIds.has(item.episodeGroupId ?? item.queryId)) }; // Returns disjoint grouped splits and leaves a one-group dataset train-only until more labels are collected.
} // Ends splitJudgmentsByEpisode.
