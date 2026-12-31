/**
 * Public package entry point.
 *
 * Keep this barrel intentionally curated: it exposes stable app-facing APIs
 * without creating ambiguous duplicate exports from internal implementation
 * modules.
 */
export { RoleplayMemoryEngine } from './roleplayMemoryEngine';
export { createAndroidNativeModelBridge } from './androidNativeModelBridge';
export type { AndroidNativeModelBridge, AndroidNativeModelHealth } from './androidNativeModelBridge';
export { DenseSemanticIndex, OnDeviceDenseRetrieval, embeddingGemmaDocumentInput, embeddingGemmaQueryInput } from './onDeviceDenseRetrieval';
export type { DenseEmbeddingProvider, CrossEncoderReranker, DenseMemoryDocument, DenseSearchHit, OnDeviceRetrievalOptions } from './onDeviceDenseRetrieval';
export type {
  EpisodicContextItem,
  MemoryContextItem,
  MemoryContextOptions,
  MemoryContextResult,
  MemoryEngineSnapshot,
  MemoryIngestResult,
  NarrativeContextItem,
  SemanticMemoryDocumentPayload,
} from './roleplayMemoryEngine';

export {
  createStoryTimeRange,
  renderStoryTimeDirective,
  resolveStoryTimeOffsets,
  resolveStoryTimeText,
} from './relativeStoryTime';
export type {
  ResolvedStoryTimeReference,
  StoryTimeAnchorInput,
  StoryTimeRange,
  StoryTimeResolution,
  UnresolvedStoryTimeReference,
} from './relativeStoryTime';

export { evaluateRetrievalCase, evaluateRetrievalSet } from './retrievalEvaluation';
export type {
  RetrievalCaseMetrics,
  RetrievalEvaluationCase,
  RetrievalEvaluationSummary,
} from './retrievalEvaluation';

export {
  EpisodicMemoryStore,
  renderEpisodeForPrompt,
  suggestEpisodeCandidates,
} from './episodicMemory';
export type {
  EpisodeDiscoveryOptions,
  EpisodeSearchHit,
  EpisodeSearchOptions,
  EpisodicMemoryInput,
  EpisodicMemoryRecord,
  EpisodicMemorySnapshot,
} from './episodicMemory';

export { normalizeStructuredMemorySummary, parseStructuredMemorySummary, renderStructuredMemorySummaryMarkdown, groupMemoryRecordsByKind } from './memorySummary';
export type { MemorySummaryCategory, MemorySummaryItem, MemorySummarySection, StructuredMemorySummary } from './memorySummary';

export { NpcProfileRegistry, createNpcProfileCandidatesFromLorebook } from './npcProfile';
export type { NpcIdentityProfile, NpcProfileReviewStatus, NpcProfileSnapshot } from './npcProfile';
export { SocialRelationshipGraph, classifyAddressTerm } from './socialRelations';
export type { SocialEdge, SocialGraphSnapshot, SocialRelation, AddressUse, AddressCategory } from './socialRelations';

export { TemporalWorldStateEngine } from './temporalWorldState';
export type { WorldEntity, WorldEntityInput, WorldEntityKind, WorldFact, WorldFactInput, WorldFactKind, WorldFactStatus, WorldReviewStatus, WorldAgeAnchor, TemporalWorldSnapshot, LegacyTemporalWorldSnapshot, WorldQuery } from './temporalWorldState';
export { RoleplayKnowledgeGraph, buildKnowledgeGraph } from './knowledgeGraph';
export type { KnowledgeBasis, KnowledgeEpistemicStatus, KnowledgeEvent, KnowledgeEventInput, KnowledgeUtteranceInput, KnowledgeObservationInput, KnowledgeFact, KnowledgeGrant, KnowledgeGrantInput, KnowledgeGraphSnapshot, LegacyKnowledgeGraphSnapshot } from './knowledgeGraph';
export type { NpcProfileEvolution, NpcEvolutionField, NpcEvolutionOperation, LegacyNpcProfileSnapshot } from './npcProfile';
export type { LegacySocialGraphSnapshot, SocialRelationEvent, SocialEdgeStatus } from './socialRelations';

export { registerEnvironmentalActivity, isEnvironmentalActivityEntity, renderEnvironmentalGroundingContext, authorizeEnvironmentalObservation } from './environmentalGrounding';
export type { EnvironmentalActivityInput, EnvironmentalActivityStatus, EnvironmentalObservation, EnvironmentalModality, EnvironmentalChannel, EnvironmentalGroundingOptions } from './environmentalGrounding';

export { renderRoleplayModePrompt, resolveRoleplayMode, validateRoleplayModeProfile } from './roleplayMode';
export type { RoleplayGenre, RoleplayPurpose, RoleplayModeProfile, RoleplayModeDetectionInput, RoleplayModeResolution, RoleplayModeSource } from './roleplayMode';
