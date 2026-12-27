/**
 * Public package entry point.
 *
 * Keep this barrel intentionally curated: it exposes stable app-facing APIs
 * without creating ambiguous duplicate exports from internal implementation
 * modules.
 */
export { RoleplayMemoryEngine } from './roleplayMemoryEngine';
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
