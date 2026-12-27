/**
 * learningToRank.test.ts — integration-oriented tests for v3.6 ranking.
 *
 * Run after compiling the package with:
 *   node dist/learningToRank.test.js
 *
 * These tests use synthetic examples because the private lorebook is not part of this source package.
 */

import { LorebookSearch } from './lorebookSearch'; // Uses the same search engine that the host roleplay app already builds.
import { searchRoleplayHybrid } from './hybridRetrieval'; // Verifies that the new ranker is connected to the real retrieval pipeline.
import { planContext } from './contextPlanner'; // Verifies that the app-facing context planner exposes optional ranking diagnostics.
import { createLTRTrainingRows, evaluateRanking, scoreHeuristic, scoreLambdaMART, serializeLambdaMARTModel, deserializeLambdaMARTModel, trainLambdaMART } from './learningToRank'; // Tests both immediate baseline ranking and optional offline training.
import type { LTRTrainingRow, RankFeatureVector } from './learningToRank'; // Keeps the synthetic training set aligned with the runtime feature schema.

function assert(condition: unknown, message: string): asserts condition { // Defines a dependency-free assertion helper that works with the package tsconfig.
  if (!condition) throw new Error(`FAIL: ${message}`); // Stops the test immediately and explains the failed expectation.
} // Ends assert.

function equal<T>(actual: T, expected: T, message: string): void { // Defines a strict equality helper for readable result checks.
  assert(actual === expected, `${message}; expected ${String(expected)}, got ${String(actual)}`); // Prints both values when an exact expectation is violated.
} // Ends equal.

/** Creates a complete zero-filled feature vector before each test changes selected signals. */
function blankFeatures(): RankFeatureVector { // Avoids accidental missing values in tests and example integration code.
  return { rrf: 0, lexical: 0, semantic: 0, entity: 0, keyMatch: 0, phrase: 0, proximity: 0, scenePlace: 0, temporalProximity: 0, recency: 0, futurePenalty: 0, facetAgreement: 0, structuredEntity: 0, graphEvidence: 0, freshness: 0, kindPrior: 0.5, exactQueryPhrase: 0 }; // Returns every required feature with a neutral default.
} // Ends blankFeatures.

/** Builds repeated query groups where the relevant document has stronger entity and scene evidence. */
function makeTrainingRows(): LTRTrainingRow[] { // Creates deterministic labels so model behaviour can be tested without user data.
  const rows: LTRTrainingRow[] = []; // Collects all query/document judgements for the trainer.
  for (let query = 0; query < 8; query++) { // Creates eight independent query groups to test within-query ranking.
    const relevant = blankFeatures(); // Starts the target candidate from a complete neutral feature vector.
    relevant.rrf = 0.55; // Gives the target a moderate fused rank instead of making RRF alone solve the task.
    relevant.lexical = 0.6; // Gives the target reasonable word overlap.
    relevant.entity = 1; // Marks the target as a strong entity-related result.
    relevant.scenePlace = 1; // Marks the target as a strong match for the active scene location.
    const lexicalNoise = blankFeatures(); // Creates an irrelevant result that looks strong by raw keyword overlap.
    lexicalNoise.rrf = 0.8; // Gives the irrelevant candidate a better initial fused rank.
    lexicalNoise.lexical = 1; // Makes the lexical-only candidate look deceptively attractive.
    const futureNoise = blankFeatures(); // Creates a result that belongs to a later story event.
    futureNoise.rrf = 0.65; // Gives the future event a moderate first-stage retrieval score.
    futureNoise.lexical = 0.7; // Makes the future event textually relevant to the query.
    futureNoise.futurePenalty = 1; // Marks the event as occurring after the current story scene.
    rows.push({ queryId: `query-${query}`, documentId: `relevant-${query}`, relevance: 4, features: relevant }); // Labels the entity-and-scene-aligned candidate as essential.
    rows.push({ queryId: `query-${query}`, documentId: `lexical-${query}`, relevance: 0, features: lexicalNoise }); // Labels the lexical-only candidate as irrelevant.
    rows.push({ queryId: `query-${query}`, documentId: `future-${query}`, relevance: 0, features: futureNoise }); // Labels the future event as irrelevant for this current-scene query.
  } // Finishes the synthetic query groups.
  return rows; // Returns the labelled dataset for training and evaluation.
} // Ends makeTrainingRows.

/** Runs the standalone ranker tests and the integrated hybrid-retrieval permission test. */
function run(): void { // Keeps the test executable directly after TypeScript compilation.
  const rows = makeTrainingRows(); // Builds the deterministic human-labelled training examples.
  const trained = trainLambdaMART(rows, { trees: 20, maxDepth: 2, minLeafRows: 1, learningRate: 0.08 }); // Trains a small model using only this synthetic labelled dataset.
  const before = evaluateRanking(rows, features => scoreHeuristic(features)); // Measures the transparent baseline before learned ranking.
  const after = evaluateRanking(rows, features => scoreLambdaMART(trained, features)); // Measures the learned model using the same held-out-style examples.
  equal(after.queries, 8, 'all synthetic query groups are evaluated'); // Confirms every query group contributes to evaluation.
  assert(after.ndcgAt5 >= before.ndcgAt5, 'training does not reduce top-five quality on the controlled fixture'); // Ensures training does not reduce top-five quality on this controlled fixture.
  assert(after.mrr >= before.mrr, 'the relevant item is not pushed farther down by the learned model'); // Ensures the relevant item is not pushed farther down by the learned model.
  const restored = deserializeLambdaMARTModel(serializeLambdaMARTModel(trained)); // Verifies that a model survives the documented JSON save/load flow.
  equal(scoreLambdaMART(restored, rows[0].features), scoreLambdaMART(trained, rows[0].features), 'restored inference matches the original model'); // Confirms restored inference matches the original model exactly.

  const engine = new LorebookSearch(); // Builds an in-memory search index for the integration test.
  engine.addMany([ // Adds one permitted memory and one explicitly blocked memory to the same candidate pool.
    { id: 'public-breakfast', text: 'Dhanu sarapan kopi di penthouse bersama Nadia pada pagi hari.', knowledge: { visibility: 'public' } }, // Creates a scene fact that strict NPC retrieval may use because the source explicitly marks it public.
    { id: 'private-conversation', text: 'Dhanu sarapan kopi lalu Nadia membahas rahasia pribadi di penthouse.', knowledge: { visibility: 'private', knownBy: ['character:other'] } }, // Creates a tempting private memory that the current NPC must not receive.
  ]); // Finishes creating the test index.
  const retrieved = searchRoleplayHybrid(engine, undefined, 'Dhanu sarapan kopi di penthouse Nadia', { limit: 10, pool: 20, session: false, candidateFilter: chunk => chunk.id !== 'private-conversation' }); // Applies the host permission filter before candidates reach the ranking stage.
  assert(retrieved.hits.some(hit => hit.id === 'public-breakfast'), 'permitted memory remains retrievable'); // Confirms the permitted matching memory is retrievable.
  assert(!retrieved.hits.some(hit => hit.id === 'private-conversation'), 'hard candidate filter blocks private memory'); // Confirms a strong text match cannot bypass the hard candidate filter.
  equal(retrieved.debug.rankingMode, 'heuristic', 'baseline is used when no trained model is configured'); // Confirms the no-model default uses the documented baseline ranker.
  equal(retrieved.debug.trainedModelUsed, false, 'runtime does not claim an untrained model is active'); // Confirms the runtime does not claim to be using a trained model.
  const learnedResult = searchRoleplayHybrid(engine, undefined, 'Dhanu sarapan kopi di penthouse Nadia', { limit: 10, pool: 20, session: false, candidateFilter: chunk => chunk.id !== 'private-conversation', rankerMode: 'lambdamart', rankerModel: restored }); // Runs the trained model through the full hybrid retrieval path after the same permission filter.
  equal(learnedResult.debug.trainedModelUsed, true, 'hybrid retrieval confirms the supplied trained model was used'); // Verifies that the pipeline uses the supplied LambdaMART model instead of silently falling back.
  assert(!learnedResult.hits.some(hit => hit.id === 'private-conversation'), 'trained ranking cannot restore a chunk blocked by the permission filter'); // Proves that learned ranking still cannot bypass NPC knowledge permissions.
  assert(retrieved.hits.every(hit => Number.isFinite(hit.ranking.score)), 'every result has a finite second-stage score'); // Confirms every returned result has a finite second-stage score.
  assert(retrieved.hits.every(hit => Number.isFinite(hit.ranking.features.rrf)), 'every result includes an RRF audit feature'); // Confirms the ranking feature audit payload is present.
  const plan = planContext(engine, { maxContextTokens: 4096, maxOutputTokens: 512, loreShare: 0.5, query: 'Dhanu sarapan kopi di penthouse Nadia', messages: [], perspectiveCharacterId: 'character:dhanu', knowledgeIsolation: 'strict', captureRankingDiagnostics: true }); // Runs the actual application-facing context planner with strict NPC knowledge filtering and diagnostics enabled.
  assert(plan.ranking?.candidates.some(candidate => candidate.id === 'public-breakfast'), 'context planner diagnostics include permitted memory candidates'); // Confirms the app can inspect safe candidate features for offline evaluation.
  assert(!plan.ranking?.candidates.some(candidate => candidate.id === 'private-conversation'), 'context planner diagnostics never expose candidates blocked by strict knowledge isolation'); // Confirms training diagnostics cannot become a side channel for private lore.
  const labels = createLTRTrainingRows('turn:breakfast-1', plan.ranking?.candidates ?? [], { 'public-breakfast': 4 }); // Converts a human relevance grade into a training row without auto-labelling unreviewed candidates.
  equal(labels.length, 1, 'only explicitly labelled diagnostic candidates become training rows'); // Confirms missing feedback is not silently converted to a relevance grade of zero.

  let missingModelRejected = false; // Tracks whether explicit LambdaMART mode correctly rejects a missing model.
  try { searchRoleplayHybrid(engine, undefined, 'Dhanu sarapan kopi', { rankerMode: 'lambdamart' }); } catch { missingModelRejected = true; } // Attempts the invalid configuration without hiding its expected error.
  equal(missingModelRejected, true, 'explicit LambdaMART mode rejects a missing model'); // Ensures the app cannot silently believe an untrained model is active.
  console.log('v3.6 learning-to-rank tests passed'); // Prints the exact completion status consumed by a terminal test run.
} // Ends run.

run(); // Executes the test cases when this file is run with Node.
