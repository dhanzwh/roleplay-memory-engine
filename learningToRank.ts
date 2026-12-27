/**
 * learningToRank.ts — v3.6 second-stage ranking and offline LambdaMART training.
 *
 * Integration purpose:
 * - Call the heuristic scorer after BM25F, graph expansion, and RRF have created candidates.
 * - Train a LambdaMART model offline from human-labelled query/document relevance grades.
 * - Load the saved model in your app and pass it to searchRoleplayHybrid or planContext.
 * - Never use a ranking score as permission to reveal a private memory; permissions remain a hard filter.
 */

/** Lists the numeric features shared by retrieval, baseline ranking, and trained models. */
export const RANK_FEATURE_NAMES = [
  'rrf', // Agreement between independent first-stage retrieval streams.
  'lexical', // Existing keyword relevance from the main search engine.
  'semantic', // Optional embedding similarity supplied by the host app.
  'entity', // Existing entity-token relevance from the lexical index.
  'keyMatch', // Explicit lorebook trigger-key match.
  'phrase', // Existing exact or near-phrase retrieval evidence.
  'proximity', // Closeness of query terms within a candidate chunk.
  'scenePlace', // Match between candidate location and the active/requested place.
  'temporalProximity', // Match to an explicitly requested time or nearby current story time.
  'recency', // Relative story order of the candidate memory.
  'futurePenalty', // Marks content dated after the active story scene.
  'facetAgreement', // Support from separate action, dialogue, or narration searches.
  'structuredEntity', // Explicit candidate-text mentions of BM25F-resolved characters or assets.
  'graphEvidence', // Explicit candidate-text mentions of relevant graph labels.
  'freshness', // Prefers memories not already repeated in recent turns.
  'kindPrior', // Small prior for configured chunk kinds such as pinned or summary.
  'exactQueryPhrase', // Complete query phrase found inside the candidate chunk.
] as const; // Keep this feature order stable because serialized LambdaMART trees refer to these names.

/** Restricts feature keys so training data and runtime candidates use one shared schema. */
export type RankFeatureName = typeof RANK_FEATURE_NAMES[number]; // Exposes the stable feature-name union to the integration layer.

/** Stores the normalized evidence available for ranking one retrieved memory chunk. */
export type RankFeatureVector = Record<RankFeatureName, number>; // Uses a complete record so missing values are handled before scoring.

/** Provides readable weights for the deterministic fallback used before a model is trained. */
export type RankFeatureWeights = Partial<Record<RankFeatureName, number>>; // Lets the app tune the baseline without changing retrieval code.

/** Stores one training example; relevance is a human judgement, not an automatically guessed score. */
export interface LTRTrainingRow { // Groups documents by query so LambdaMART compares candidates for the same request.
  queryId: string; // Identifies one original user query or roleplay turn.
  documentId: string; // Identifies the lore chunk or memory candidate being judged.
  relevance: number; // Uses graded relevance such as 0=irrelevant, 1=weak, 2=useful, 3=strong, 4=essential.
  features: RankFeatureVector; // Stores the exact feature values that were present when the judgement was collected.
} // Ends LTRTrainingRow.

/** Describes the ranking diagnostics returned by planContext for one candidate. */
export interface LTRCandidateDiagnostic { // Lets the app collect labels without logging private memory text.
  id: string; // Identifies the exact chunk whose relevance a reviewer will judge.
  score: number; // Stores the final score produced by the active second-stage ranker.
  features: RankFeatureVector; // Stores the feature values needed to reproduce this candidate's training example.
} // Ends LTRCandidateDiagnostic.

/** Converts human judgements into training rows; unlabelled candidates are deliberately skipped. */
export function createLTRTrainingRows(queryId: string, candidates: LTRCandidateDiagnostic[], relevanceByDocumentId: Record<string, number>): LTRTrainingRow[] { // Connects app-side feedback forms to the offline trainer.
  if (!queryId.trim()) throw new Error('A non-empty queryId is required when recording ranking judgements.'); // Requires a stable turn/query identifier for within-query comparisons.
  return candidates.flatMap(candidate => { // Visits only candidates the permission-filtered retrieval pipeline actually exposed.
    const relevance = relevanceByDocumentId[candidate.id]; // Looks up a human-provided relevance grade for this exact chunk ID.
    if (relevance === undefined) return []; // Ignores candidates the reviewer did not label instead of treating missing labels as irrelevant.
    if (!Number.isFinite(relevance) || relevance < 0) throw new Error(`Invalid relevance grade for ${candidate.id}.`); // Rejects invalid labels before they enter the training data.
    return [{ queryId, documentId: candidate.id, relevance, features: { ...candidate.features } }]; // Stores a detached feature snapshot with the human grade.
  }); // Finishes converting the labelled candidate list.
} // Ends createLTRTrainingRows.

/** Represents a terminal prediction or a feature-threshold split in a decision tree. */
export type LambdaMARTTreeNode = // Keeps the exported tree format simple enough to store as JSON.
  | { value: number } // Returns a leaf score when a candidate reaches this terminal node.
  | { feature: RankFeatureName; threshold: number; left: LambdaMARTTreeNode; right: LambdaMARTTreeNode }; // Routes candidates left or right using one feature threshold.

/** Defines a portable model that can be saved with a campaign or application configuration. */
export interface LambdaMARTModel { // Stores only inference data; training rows remain in a separate dataset.
  version: 1; // Allows future app versions to migrate the model format safely.
  algorithm: 'LambdaMART'; // Makes the training method explicit when the model is loaded.
  featureNames: RankFeatureName[]; // Records the features expected by every tree in this model.
  learningRate: number; // Controls how strongly each tree contributes to the final score.
  baseScore: number; // Stores the initial score before the tree ensemble is evaluated.
  trees: LambdaMARTTreeNode[]; // Stores the learned decision trees in boosting order.
  trainingQueries: number; // Reports how many distinct queries were represented in the training data.
  trainingRows: number; // Reports how many judged query/document pairs were used.
  createdAt: string; // Records when the model was trained for audit and deployment tracking.
} // Ends LambdaMARTModel.

/** Configures deterministic model training so repeated training runs are reproducible. */
export interface LambdaMARTTrainingOptions { // Exposes only the knobs an app developer is expected to tune.
  trees?: number; // Sets the number of boosting rounds; more trees can overfit small roleplay datasets.
  maxDepth?: number; // Limits tree complexity; shallow trees are safer when training data is limited.
  minLeafRows?: number; // Requires enough examples on both sides before the trainer accepts a split.
  learningRate?: number; // Shrinks each tree contribution to reduce unstable updates.
  l2?: number; // Stabilizes leaf values when a leaf has very little pairwise evidence.
  maxThresholds?: number; // Caps candidate thresholds per feature to keep training practical on a desktop.
} // Ends LambdaMARTTrainingOptions.

/** Reports retrieval quality after ranking against human-assigned relevance grades. */
export interface RankingEvaluation { // Gives comparable metrics for baseline and trained models.
  queries: number; // Counts query groups that had at least one judged candidate.
  rows: number; // Counts all judged candidates included in the evaluation.
  ndcgAt5: number; // Measures graded ranking quality within the first five positions.
  ndcgAt10: number; // Measures graded ranking quality within the first ten positions.
  mrr: number; // Measures the reciprocal rank of the first relevant result.
} // Ends RankingEvaluation.

/** Supplies conservative baseline weights before the app has enough labels for learning. */
export const DEFAULT_RANK_WEIGHTS: Record<RankFeatureName, number> = { // Keeps the immediate fallback auditable and easy to tune.
  rrf: 1.0, // Makes cross-retriever agreement the strongest general ranking signal.
  lexical: 0.12, // Rewards exact word overlap without allowing it to dominate independent retrieval agreement.
  semantic: 0.12, // Gives precomputed embedding similarity a useful but bounded influence.
  entity: 0.10, // Rewards the existing entity feature when the query names a person or object.
  keyMatch: 0.07, // Gives explicit lorebook keys a small relevance boost.
  phrase: 0.08, // Rewards phrase-level matches more than isolated token overlap.
  proximity: 0.04, // Rewards close token proximity for names and multiword concepts.
  scenePlace: 0.09, // Rewards memories associated with the current or requested location.
  temporalProximity: 0.08, // Rewards memories near an explicitly mentioned story date.
  recency: 0.02, // Adds a small preference for newer story memories when all else is similar.
  futurePenalty: -0.25, // Pushes events from after the current scene down instead of treating them as past canon.
  facetAgreement: 0.10, // Rewards candidates found by more than one roleplay input facet.
  structuredEntity: 0.12, // Rewards a chunk that explicitly mentions a structured entity found by BM25F.
  graphEvidence: 0.08, // Rewards a chunk that explicitly mentions a graph result relevant to the query.
  freshness: 0.03, // Slightly prefers candidates not already repeated in recent turns.
  kindPrior: 0.02, // Adds only a mild prior for useful chunk kinds such as pinned memories.
  exactQueryPhrase: 0.10, // Rewards a direct phrase match while retaining the other ranking signals.
}; // Ends DEFAULT_RANK_WEIGHTS.

/** Clamps noisy feature values into a predictable interval for a baseline or tree model. */
export function clamp01(value: number): number { // Keeps feature extraction safe when old indexes contain unusual values.
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0; // Converts invalid numbers to zero and bounds finite values.
} // Ends clamp01.

/** Normalizes RRF scores relative to the strongest candidate in the same result set. */
export function normalizeScores(values: number[]): number[] { // Prevents the absolute score range from changing across different queries.
  const max = Math.max(0, ...values.filter(Number.isFinite)); // Finds the largest finite score without assuming the result list is non-empty.
  return max <= 0 ? values.map(() => 0) : values.map(value => clamp01(value / max)); // Returns safe zeroes for empty evidence and normalized values otherwise.
} // Ends normalizeScores.

/** Scores one feature vector with the readable fallback weights. */
export function scoreHeuristic(features: RankFeatureVector, weights: RankFeatureWeights = {}): number { // Provides useful ranking immediately, before an offline model exists.
  const activeWeights = { ...DEFAULT_RANK_WEIGHTS, ...weights }; // Applies application overrides while retaining defaults for omitted features.
  return RANK_FEATURE_NAMES.reduce((score, feature) => score + clamp01(features[feature]) * (activeWeights[feature] ?? 0), 0); // Combines normalized feature evidence using the configured signed weights.
} // Ends scoreHeuristic.

/** Evaluates one serialized tree by following feature thresholds until it reaches a leaf. */
function scoreTree(node: LambdaMARTTreeNode, features: RankFeatureVector): number { // Keeps tree traversal shared by training updates and normal inference.
  if ('value' in node) return node.value; // Returns the stored prediction when the current node is a leaf.
  return scoreTree(features[node.feature] <= node.threshold ? node.left : node.right, features); // Selects one child using the candidate's feature value.
} // Ends scoreTree.

/** Scores a candidate with a trained LambdaMART model. */
export function scoreLambdaMART(model: LambdaMARTModel, features: RankFeatureVector): number { // Lets the host app run model inference without any ML dependency.
  let score = model.baseScore; // Starts from the constant model bias learned by the training setup.
  for (const tree of model.trees) score += model.learningRate * scoreTree(tree, features); // Adds each boosted tree prediction at the configured shrinkage rate.
  return Number.isFinite(score) ? score : 0; // Prevents malformed model output from corrupting the final result ordering.
} // Ends scoreLambdaMART.

/** Converts relevance grades into the gain used by normalized discounted cumulative gain. */
function gain(relevance: number): number { // Uses exponential gain so highly relevant examples matter more than weakly relevant ones.
  return Math.pow(2, Math.max(0, relevance)) - 1; // Maps grades 0,1,2,3,4 to gains 0,1,3,7,15.
} // Ends gain.

/** Calculates the logarithmic rank discount used by NDCG and LambdaRank pair weights. */
function discount(rank: number): number { // Accepts one-based ranks to match how lists are shown to the roleplay model.
  return 1 / Math.log2(rank + 1); // Gives earlier positions more influence than lower positions.
} // Ends discount.

/** Groups training rows by query while retaining their original row indices. */
function groupRows(rows: LTRTrainingRow[]): Map<string, number[]> { // Prevents LambdaMART from comparing documents belonging to different user queries.
  const groups = new Map<string, number[]>(); // Creates one index list for each unique query ID.
  rows.forEach((row, index) => { // Visits every judgement exactly once.
    const indexes = groups.get(row.queryId) ?? []; // Reuses the query's list or starts a new one.
    indexes.push(index); // Adds the current training row to its query group.
    groups.set(row.queryId, indexes); // Saves the updated group for later pairwise comparisons.
  }); // Finishes grouping the input rows.
  return groups; // Returns query groups as stable row-index lists.
} // Ends groupRows.

/** Computes LambdaRank gradients and Hessians using within-query document pairs. */
function calculateLambdas(rows: LTRTrainingRow[], groups: Map<string, number[]>, predictions: number[]): { gradients: number[]; hessians: number[] } { // Builds the pseudo-responses used to fit the next tree.
  const gradients = rows.map(() => 0); // Initializes a zero gradient for every judged candidate.
  const hessians = rows.map(() => 0); // Initializes a zero curvature value for every judged candidate.
  for (const indexes of groups.values()) { // Computes pairwise preferences only inside a single query group.
    if (indexes.length < 2) continue; // Skips queries that have no candidate pair to compare.
    const sorted = indexes.slice().sort((a, b) => predictions[b] - predictions[a] || a - b); // Orders candidates by the model's current predictions.
    const ranks = new Map<number, number>(); // Maps each training-row index to its current one-based rank.
    sorted.forEach((index, rank) => ranks.set(index, rank + 1)); // Records current positions for NDCG-weighted pair updates.
    const ideal = indexes.map(index => rows[index].relevance).sort((a, b) => b - a); // Builds the best possible relevance order for this query.
    const idcg = ideal.reduce((sum, relevance, index) => sum + gain(relevance) * discount(index + 1), 0); // Calculates the ideal discounted gain for normalization.
    if (idcg <= 0) continue; // Ignores query groups where every candidate is judged irrelevant.
    for (let left = 0; left < indexes.length; left++) { // Enumerates the first candidate in every possible pair.
      for (let right = left + 1; right < indexes.length; right++) { // Enumerates the second candidate without duplicating a pair.
        const first = indexes[left]; // Stores the first original row index for readable pair calculations.
        const second = indexes[right]; // Stores the second original row index for readable pair calculations.
        const firstRelevance = rows[first].relevance; // Reads the first candidate's human-assigned relevance grade.
        const secondRelevance = rows[second].relevance; // Reads the second candidate's human-assigned relevance grade.
        if (firstRelevance === secondRelevance) continue; // Equal labels provide no pairwise preference signal.
        const preferred = firstRelevance > secondRelevance ? first : second; // Identifies the candidate the model should rank higher.
        const lessRelevant = preferred === first ? second : first; // Identifies the candidate the model should rank lower.
        const preferredRank = ranks.get(preferred) ?? indexes.length; // Reads the current rank of the preferred candidate.
        const lowerRank = ranks.get(lessRelevant) ?? indexes.length; // Reads the current rank of the less relevant candidate.
        const deltaGain = Math.abs(gain(rows[preferred].relevance) - gain(rows[lessRelevant].relevance)); // Measures how much graded gain is lost by reversing this pair.
        const deltaNdcg = deltaGain * Math.abs(discount(preferredRank) - discount(lowerRank)) / idcg; // Weights the pair by how much correcting it changes NDCG.
        const margin = Math.max(-50, Math.min(50, predictions[preferred] - predictions[lessRelevant])); // Bounds the score margin so exponentiation remains numerically stable.
        const probability = 1 / (1 + Math.exp(margin)); // Estimates how likely the current model is to order this pair incorrectly.
        const lambda = deltaNdcg * probability; // Gives a stronger update to important pairs the current model orders poorly.
        const hessian = deltaNdcg * probability * (1 - probability); // Computes the pair's curvature contribution for stable Newton leaf values.
        gradients[preferred] += lambda; // Pushes the more relevant candidate toward a higher prediction.
        gradients[lessRelevant] -= lambda; // Pushes the less relevant candidate toward a lower prediction.
        hessians[preferred] += hessian; // Adds curvature evidence to the preferred candidate.
        hessians[lessRelevant] += hessian; // Adds curvature evidence to the lower-ranked candidate.
      } // Finishes comparing the current first candidate with later candidates.
    } // Finishes all candidate pairs for this query.
  } // Finishes LambdaRank calculations for all query groups.
  return { gradients, hessians }; // Returns the gradient and Hessian arrays aligned with the original training rows.
} // Ends calculateLambdas.

/** Calculates a regularized Newton leaf value for a selected group of training rows. */
function leafValue(indexes: number[], gradients: number[], hessians: number[], l2: number): number { // Produces the constant prediction stored in a terminal tree node.
  const gradientSum = indexes.reduce((sum, index) => sum + gradients[index], 0); // Totals the pairwise preference direction represented by this leaf.
  const hessianSum = indexes.reduce((sum, index) => sum + hessians[index], 0); // Totals the pairwise confidence represented by this leaf.
  return gradientSum / (hessianSum + l2); // Divides by curvature plus L2 regularization to avoid extreme leaf scores.
} // Ends leafValue.

/** Finds the best deterministic split threshold for one decision-tree node. */
function bestSplit(indexes: number[], rows: LTRTrainingRow[], gradients: number[], hessians: number[], options: Required<LambdaMARTTrainingOptions>): { feature: RankFeatureName; threshold: number; gain: number; left: number[]; right: number[] } | null { // Searches all features for the largest regularized gain improvement.
  let best: { feature: RankFeatureName; threshold: number; gain: number; left: number[]; right: number[] } | null = null; // Starts without a valid split.
  const totalGradient = indexes.reduce((sum, index) => sum + gradients[index], 0); // Computes the parent node's gradient total once.
  const totalHessian = indexes.reduce((sum, index) => sum + hessians[index], 0); // Computes the parent node's Hessian total once.
  for (const feature of RANK_FEATURE_NAMES) { // Tests every stable ranking feature.
    const uniqueValues = [...new Set(indexes.map(index => rows[index].features[feature]).filter(Number.isFinite))].sort((a, b) => a - b); // Collects finite observed values in ascending order.
    if (uniqueValues.length < 2) continue; // A constant feature cannot split this node.
    let thresholds = uniqueValues.slice(0, -1).map((value, index) => (value + uniqueValues[index + 1]) / 2); // Creates midpoint thresholds between distinct values.
    if (thresholds.length > options.maxThresholds) { // Reduces split work when a feature has many unique values.
      const sampled: number[] = []; // Holds evenly spaced candidate thresholds.
      for (let slot = 0; slot < options.maxThresholds; slot++) { // Samples no more than the configured threshold budget.
        const position = Math.floor((slot + 0.5) * thresholds.length / options.maxThresholds); // Chooses a reproducible threshold position.
        sampled.push(thresholds[position]); // Adds the selected candidate threshold.
      } // Finishes deterministic threshold sampling.
      thresholds = [...new Set(sampled)]; // Removes any duplicate threshold caused by rounding.
    } // Finishes threshold-count limiting.
    for (const threshold of thresholds) { // Tests each candidate split for the active feature.
      const left = indexes.filter(index => rows[index].features[feature] <= threshold); // Sends smaller feature values to the left child.
      const right = indexes.filter(index => rows[index].features[feature] > threshold); // Sends larger feature values to the right child.
      if (left.length < options.minLeafRows || right.length < options.minLeafRows) continue; // Rejects splits that would create an under-sized leaf.
      const leftGradient = left.reduce((sum, index) => sum + gradients[index], 0); // Totals the left child's preference gradient.
      const rightGradient = totalGradient - leftGradient; // Derives the right gradient without another full pass.
      const leftHessian = left.reduce((sum, index) => sum + hessians[index], 0); // Totals the left child's curvature evidence.
      const rightHessian = totalHessian - leftHessian; // Derives the right curvature evidence from the parent total.
      const gain = leftGradient ** 2 / (leftHessian + options.l2) + rightGradient ** 2 / (rightHessian + options.l2) - totalGradient ** 2 / (totalHessian + options.l2); // Measures improvement over keeping the parent as one leaf.
      if (!best || gain > best.gain) best = { feature, threshold, gain, left, right }; // Retains the strongest positive or least-bad split deterministically.
    } // Finishes evaluating thresholds for this feature.
  } // Finishes checking all features.
  return best && best.gain > 1e-12 ? best : null; // Returns only a meaningful split and otherwise requests a leaf.
} // Ends bestSplit.

/** Builds one shallow regression tree from current LambdaRank gradients and Hessians. */
function buildTree(indexes: number[], depth: number, rows: LTRTrainingRow[], gradients: number[], hessians: number[], options: Required<LambdaMARTTrainingOptions>): LambdaMARTTreeNode { // Fits one boosting-round tree recursively.
  const terminal = depth >= options.maxDepth || indexes.length < options.minLeafRows * 2; // Stops when the depth or sample count cannot support another split.
  if (terminal) return { value: leafValue(indexes, gradients, hessians, options.l2) }; // Stores a regularized constant prediction at the terminal node.
  const split = bestSplit(indexes, rows, gradients, hessians, options); // Looks for the strongest feature threshold available at this node.
  if (!split) return { value: leafValue(indexes, gradients, hessians, options.l2) }; // Keeps this node as a leaf when no useful split exists.
  return { feature: split.feature, threshold: split.threshold, left: buildTree(split.left, depth + 1, rows, gradients, hessians, options), right: buildTree(split.right, depth + 1, rows, gradients, hessians, options) }; // Stores the split and recursively fits both child branches.
} // Ends buildTree.

/** Trains a small dependency-free LambdaMART ensemble from human-labelled examples. */
export function trainLambdaMART(rows: LTRTrainingRow[], trainingOptions: LambdaMARTTrainingOptions = {}): LambdaMARTModel { // Runs offline training; do not call this for every chat message.
  const options: Required<LambdaMARTTrainingOptions> = { trees: trainingOptions.trees ?? 30, maxDepth: trainingOptions.maxDepth ?? 3, minLeafRows: trainingOptions.minLeafRows ?? 2, learningRate: trainingOptions.learningRate ?? 0.05, l2: trainingOptions.l2 ?? 1, maxThresholds: trainingOptions.maxThresholds ?? 24 }; // Applies safe defaults suitable for small-to-medium local datasets.
  if (rows.length < 4) throw new Error('LambdaMART training requires at least four judged query/document rows.'); // Refuses to produce a model from a dataset too small to compare reliably.
  if (options.trees < 1 || options.maxDepth < 1 || options.minLeafRows < 1 || options.learningRate <= 0 || options.l2 <= 0 || options.maxThresholds < 2) throw new Error('LambdaMART training options must be positive and maxThresholds must be at least two.'); // Rejects invalid configuration before allocating training state.
  for (const row of rows) { // Validates every training example before the algorithm reads its features.
    if (!row.queryId.trim() || !row.documentId.trim() || !Number.isFinite(row.relevance) || row.relevance < 0) throw new Error('Each training row requires queryId, documentId, and a non-negative finite relevance grade.'); // Requires stable IDs and usable relevance values.
    for (const feature of RANK_FEATURE_NAMES) if (!Number.isFinite(row.features[feature])) throw new Error(`Training row ${row.documentId} has a missing or invalid ${feature} feature.`); // Prevents undefined features from being treated as useful split values.
  } // Finishes input validation.
  const groups = groupRows(rows); // Builds the per-query comparison groups used by LambdaRank.
  if (![...groups.values()].some(indexes => new Set(indexes.map(index => rows[index].relevance)).size > 1)) throw new Error('LambdaMART requires at least one query with different relevance grades.'); // Requires at least one meaningful preference pair.
  const predictions = rows.map(() => 0); // Starts every candidate at the same neutral score.
  const trees: LambdaMARTTreeNode[] = []; // Collects the boosted trees in training order.
  for (let round = 0; round < options.trees; round++) { // Runs the configured number of boosting rounds.
    const { gradients, hessians } = calculateLambdas(rows, groups, predictions); // Recomputes pairwise preferences using the latest ensemble scores.
    if (hessians.every(value => value <= 1e-12)) break; // Stops safely when no informative pairwise training signal remains.
    const tree = buildTree(rows.map((_, index) => index), 0, rows, gradients, hessians, options); // Fits one tree to the current pseudo-responses.
    trees.push(tree); // Adds the newly trained tree to the model ensemble.
    rows.forEach((row, index) => { predictions[index] += options.learningRate * scoreTree(tree, row.features); }); // Updates every training prediction before the next boosting round.
  } // Finishes the boosting loop.
  return { version: 1, algorithm: 'LambdaMART', featureNames: [...RANK_FEATURE_NAMES], learningRate: options.learningRate, baseScore: 0, trees, trainingQueries: groups.size, trainingRows: rows.length, createdAt: new Date().toISOString() }; // Returns a JSON-ready model with a reproducible feature schema.
} // Ends trainLambdaMART.

/** Checks a loaded model before the host app uses it for inference. */
export function validateLambdaMARTModel(model: LambdaMARTModel): void { // Fails early when an app loads an incompatible or damaged model file.
  if (model.version !== 1 || model.algorithm !== 'LambdaMART') throw new Error('Unsupported LambdaMART model version or algorithm.'); // Rejects model formats the current runtime cannot interpret.
  if (!Array.isArray(model.featureNames) || RANK_FEATURE_NAMES.some(feature => !model.featureNames.includes(feature))) throw new Error('LambdaMART model is missing one or more required ranking features.'); // Requires every runtime feature used by the model.
  if (!Number.isFinite(model.learningRate) || model.learningRate <= 0 || !Number.isFinite(model.baseScore) || !Array.isArray(model.trees)) throw new Error('LambdaMART model metadata is invalid.'); // Validates core inference parameters before tree traversal.
  const visit = (node: LambdaMARTTreeNode): void => { // Recursively checks every branch in the supplied model.
    if (!node || typeof node !== 'object') throw new Error('LambdaMART model contains a missing or invalid tree node.'); // Rejects malformed JSON branches before using the JavaScript in-operator.
    if ('value' in node) { if (!Number.isFinite(node.value)) throw new Error('LambdaMART model contains a non-finite leaf value.'); return; } // Requires each terminal prediction to be a valid number.
    if (!RANK_FEATURE_NAMES.includes(node.feature) || !Number.isFinite(node.threshold)) throw new Error('LambdaMART model contains an invalid split feature or threshold.'); // Rejects unknown feature keys and malformed split points.
    visit(node.left); // Validates the left child before the model is accepted.
    visit(node.right); // Validates the right child before the model is accepted.
  }; // Ends the recursive tree validator.
  model.trees.forEach(visit); // Checks every tree rather than trusting a file because it parsed as JSON.
} // Ends validateLambdaMARTModel.

/** Calculates nDCG, MRR, and dataset size for a ranked set of relevance labels. */
export function evaluateRanking(rows: LTRTrainingRow[], score: (features: RankFeatureVector) => number): RankingEvaluation { // Lets developers compare the baseline and trained model on held-out queries.
  const groups = groupRows(rows); // Evaluates rankings independently so one query cannot dominate another.
  let ndcg5 = 0; // Accumulates the first-five ranking quality across queries.
  let ndcg10 = 0; // Accumulates the first-ten ranking quality across queries.
  let mrr = 0; // Accumulates the reciprocal rank of each query's first relevant candidate.
  let evaluated = 0; // Counts query groups with at least one relevant item.
  for (const indexes of groups.values()) { // Scores one query group at a time.
    const ranked = indexes.slice().sort((a, b) => score(rows[b].features) - score(rows[a].features) || rows[a].documentId.localeCompare(rows[b].documentId)); // Sorts by predicted score and uses IDs for deterministic ties.
    const ideal = indexes.map(index => rows[index].relevance).sort((a, b) => b - a); // Computes the best possible order for this query.
    const idealDcg = (limit: number): number => ideal.slice(0, limit).reduce((sum, relevance, rank) => sum + gain(relevance) * discount(rank + 1), 0); // Calculates ideal discounted gain up to a requested cutoff.
    const actualDcg = (limit: number): number => ranked.slice(0, limit).reduce((sum, index, rank) => sum + gain(rows[index].relevance) * discount(rank + 1), 0); // Calculates the model's discounted gain up to a requested cutoff.
    const idcg5 = idealDcg(5); // Calculates the denominator for nDCG@5.
    const idcg10 = idealDcg(10); // Calculates the denominator for nDCG@10.
    const relevantPosition = ranked.findIndex(index => rows[index].relevance > 0); // Finds the first result that a human judged at least weakly relevant.
    if (idcg10 <= 0) continue; // Excludes all-zero query groups because they have no relevant ranking target.
    ndcg5 += idcg5 > 0 ? actualDcg(5) / idcg5 : 0; // Adds normalized first-five quality for this query.
    ndcg10 += actualDcg(10) / idcg10; // Adds normalized first-ten quality for this query.
    mrr += relevantPosition >= 0 ? 1 / (relevantPosition + 1) : 0; // Adds reciprocal rank, or zero if no relevant candidate was returned.
    evaluated++; // Counts this query in the final metric average.
  } // Finishes all query groups.
  const divisor = Math.max(1, evaluated); // Prevents division by zero when every judgement is irrelevant.
  return { queries: evaluated, rows: rows.length, ndcgAt5: ndcg5 / divisor, ndcgAt10: ndcg10 / divisor, mrr: mrr / divisor }; // Returns query-averaged ranking metrics.
} // Ends evaluateRanking.

/** Saves a trained model as JSON so it can be shipped with app configuration or campaign data. */
export function serializeLambdaMARTModel(model: LambdaMARTModel): string { // Keeps persistence independent from a database or ML framework.
  validateLambdaMARTModel(model); // Refuses to serialize a model that the runtime itself cannot read.
  return JSON.stringify(model); // Produces a compact portable JSON representation.
} // Ends serializeLambdaMARTModel.

/** Loads and validates a JSON model file before it is attached to retrieval. */
export function deserializeLambdaMARTModel(json: string): LambdaMARTModel { // Gives the host app one safe entry point for model loading.
  const model = JSON.parse(json) as LambdaMARTModel; // Parses the saved JSON into the typed model shape.
  validateLambdaMARTModel(model); // Checks all required metadata and tree nodes before returning the model.
  return model; // Returns the validated model for runtime inference.
} // Ends deserializeLambdaMARTModel.
