/**
 * v4.2 Retrieval Evaluation.
 *
 * Computes standard ranking metrics over a labelled, privacy-safe evaluation set.
 * It does not access the lorebook, generate labels, or change production rankings.
 * Keep synthetic fixtures separate from any real-corpus evaluation report.
 */

export interface RetrievalEvaluationCase {
  /** Stable identifier for the evaluation query. */
  queryId: string;
  /** Optional human-readable query retained for report context. */
  query?: string;
  /** Ordered result IDs returned by the retrieval pipeline. */
  retrievedIds: string[];
  /** Binary relevance labels when gradedRelevance is not supplied. */
  relevantIds: string[];
  /** Optional graded relevance, where 0 means irrelevant and larger values mean more relevant. */
  gradedRelevance?: Record<string, number>;
}

export interface RetrievalCaseMetrics {
  queryId: string;
  k: number;
  retrievedCount: number;
  relevantCount: number;
  relevantRetrievedAtK: number;
  precisionAtK: number;
  recallAtK: number;
  reciprocalRank: number;
  ndcgAtK: number;
  firstRelevantRank?: number;
  missedRelevantIds: string[];
  unexpectedTopIds: string[];
}

export interface RetrievalEvaluationSummary {
  caseCount: number;
  k: number;
  meanPrecisionAtK: number;
  meanRecallAtK: number;
  meanReciprocalRank: number;
  meanNdcgAtK: number;
  cases: RetrievalCaseMetrics[];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function gradeFor(id: string, item: RetrievalEvaluationCase): number {
  if (item.gradedRelevance) return Math.max(0, Number(item.gradedRelevance[id] ?? 0));
  return item.relevantIds.includes(id) ? 1 : 0;
}

function dcg(grades: number[]): number {
  return grades.reduce((sum, grade, index) => sum + (Math.pow(2, grade) - 1) / Math.log2(index + 2), 0);
}

/**
 * Evaluates one ranked list against explicit relevance labels.
 * Duplicate retrieved IDs count only once, at their first rank.
 */
export function evaluateRetrievalCase(item: RetrievalEvaluationCase, k = 10): RetrievalCaseMetrics {
  if (!item.queryId.trim()) throw new Error('Retrieval evaluation requires a stable queryId.');
  if (!Number.isInteger(k) || k < 1) throw new Error('Evaluation k must be a positive integer.');
  const retrieved = unique(item.retrievedIds);
  const relevant = unique(item.relevantIds.filter(id => gradeFor(id, item) > 0));
  const top = retrieved.slice(0, k);
  const grades = top.map(id => gradeFor(id, item));
  const relevantRetrievedAtK = grades.filter(grade => grade > 0).length;
  const firstIndex = grades.findIndex(grade => grade > 0);
  const idealGrades = relevant.map(id => gradeFor(id, item)).sort((a, b) => b - a).slice(0, k);
  const idealDcg = dcg(idealGrades);
  const actualDcg = dcg(grades);
  const relevantSet = new Set(relevant);
  return {
    queryId: item.queryId,
    k,
    retrievedCount: retrieved.length,
    relevantCount: relevant.length,
    relevantRetrievedAtK,
    precisionAtK: relevantRetrievedAtK / k,
    recallAtK: relevant.length ? relevantRetrievedAtK / relevant.length : 0,
    reciprocalRank: firstIndex >= 0 ? 1 / (firstIndex + 1) : 0,
    ndcgAtK: idealDcg > 0 ? actualDcg / idealDcg : 0,
    firstRelevantRank: firstIndex >= 0 ? firstIndex + 1 : undefined,
    missedRelevantIds: relevant.filter(id => !top.includes(id)),
    unexpectedTopIds: top.filter(id => !relevantSet.has(id)),
  };
}

/** Aggregates per-query metrics as macro averages so long queries do not dominate the report. */
export function evaluateRetrievalSet(cases: RetrievalEvaluationCase[], k = 10): RetrievalEvaluationSummary {
  const metrics = cases.map(item => evaluateRetrievalCase(item, k));
  const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  return {
    caseCount: metrics.length,
    k,
    meanPrecisionAtK: mean(metrics.map(item => item.precisionAtK)),
    meanRecallAtK: mean(metrics.map(item => item.recallAtK)),
    meanReciprocalRank: mean(metrics.map(item => item.reciprocalRank)),
    meanNdcgAtK: mean(metrics.map(item => item.ndcgAtK)),
    cases: metrics,
  };
}
