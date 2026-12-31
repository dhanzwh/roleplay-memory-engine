/** v3.9 Roleplay Memory Engine: the app-facing facade for low-cost memory intake, consolidation, retrieval, and prompt assembly. */ // Explains that the engine composes deterministic modules and existing indexes instead of invoking a large language model.

import { estimateTokens } from './scene'; // Reuses the project's local token estimator when the host application does not provide its real tokenizer.
import { IncrementalMemoryIndex } from './incrementalMemoryIndex'; // Uses the incremental index to avoid rebuilding unrelated memory postings.
import type { MemoryIndexManifest, MemorySearchHit, MemorySearchOptions } from './incrementalMemoryIndex'; // Imports the app-facing search and persistence contracts.
import { buildMemoryAwareness, consolidateMemories, createMemoryRecords, renderMemoryForPrompt, scoreMemoryImportance } from './memoryIntelligence'; // Reuses deterministic parsing, awareness, consolidation, lossless rendering, and memory importance scoring.
import type { MemoryAwarenessFrame, MemoryAwarenessInput, MemoryConsolidationResult, MemoryIngestInput, MemoryRecord } from './memoryIntelligence'; // Imports the structured memory records and ingestion result types.
import { LorebookSearch } from './lorebookSearch'; // Constructs the existing local search engine when the host app wants custom language and indexing settings.
import { structureLorebookEntry } from './lorebookStructure';
import type { StructuredLoreEntry } from './lorebookStructure'; // Derives deterministic typed metadata and retrieval tags from every imported lorebook chunk.
import type { Chunk, Config as SearchConfig, Features } from './lorebookSearch'; // Uses existing lorebook chunk, feature-vector, and search configuration contracts.
import { EpisodicMemoryStore, renderEpisodeForPrompt, suggestEpisodeCandidates } from './episodicMemory'; // Adds event-level memory, review-only extraction, and prompt rendering for distinct visits.
import type { EpisodeDiscoveryOptions, EpisodicMemoryInput, EpisodicMemoryRecord, EpisodicMemorySnapshot } from './episodicMemory'; // Imports the app-facing episode creation and persistence contracts.
import { createCoreGeographyRegistry, GeographicIdentityRegistry } from './geographicIdentity'; // Adds exact country identity and generated-output validation without fuzzy country matching.
import type { GeographicOutputValidation, GeographicRegistrySnapshot } from './geographicIdentity'; // Imports geography validation and persistence result types.
import { CharacterVoiceRegistry, createCoreVoiceRegistry } from './characterVoice';
import { NpcProfileRegistry } from './npcProfile';
import type { NpcIdentityProfile, NpcProfileSnapshot, LegacyNpcProfileSnapshot, NpcProfileEvolution, NpcEvolutionField, NpcEvolutionOperation, NpcProfileReviewStatus } from './npcProfile';
import { SocialRelationshipGraph } from './socialRelations';
import type { SocialGraphSnapshot, LegacySocialGraphSnapshot, SocialRelation } from './socialRelations';
import { TemporalWorldStateEngine } from './temporalWorldState';
import { renderEnvironmentalGroundingContext } from './environmentalGrounding';
import type { TemporalWorldSnapshot, WorldEntityInput, WorldFactInput, WorldReviewStatus } from './temporalWorldState';
import { RoleplayKnowledgeGraph } from './knowledgeGraph';
import type { KnowledgeGraphSnapshot, KnowledgeEventInput, KnowledgeUtteranceInput } from './knowledgeGraph';
import type { VoiceDirective, VoiceResolutionInput, VoiceStyleSnapshot, VoiceValidationResult } from './characterVoice'; // Imports the app-facing voice configuration, prompt, and validation contracts.
import { NarrativeCausalMemoryEngine } from './narrativeCausality'; // Adds explicit causal recall over accepted episodic events without inferring causes from chronology.
import type { CausalMemoryInput, CausalMemoryLink, NarrativeCausalSnapshot, NarrativeRecallOptions, NarrativeRecallResult } from './narrativeCausality'; // Imports the causal-link, persistence, and perspective-safe recall contracts.
import { SemanticRetrievalIndex, semanticTextForMemory } from './semanticRetrieval'; // Adds optional ColBERT MaxSim retrieval while keeping the lexical index as a reliable fallback.
import type { SemanticQueryVectors, SemanticSearchOptions, SemanticVectorDocumentInput } from './semanticRetrieval'; // Imports query vectors, bounded retrieval options, and derived document-vector payload contracts.
import { reciprocalRankFuseSources } from './semanticFusion'; // Combines BM25F and ColBERT results by rank instead of mixing incompatible raw score scales.
import { renderStoryTimeDirective, resolveStoryTimeOffsets, resolveStoryTimeText } from './relativeStoryTime'; // Anchors relative dates to the active fictional scene and exposes exact date windows for episodic recall.
import type { StoryTimeAnchorInput, StoryTimeResolution } from './relativeStoryTime'; // Defines the host-supplied scene clock and auditable temporal resolution result.
import { renderRoleplayModePrompt, resolveRoleplayMode as resolveCampaignRoleplayMode, validateRoleplayModeProfile } from './roleplayMode';
import type { RoleplayModeDetectionInput, RoleplayModeProfile, RoleplayModeResolution } from './roleplayMode';

export interface MemoryEngineSnapshot {
  version: 6; // Identifies the v4.9 snapshot schema with persisted campaign genre/purpose presentation state.
  roleplayMode: RoleplayModeProfile | null; // Persists the active per-session genre and purpose contract without changing source memories.
  revision: number; // Stores the engine-level revision for campaign-save and incremental-sync diagnostics.
  records: MemoryRecord[]; // Stores all source-backed memories without rewriting the original lorebook or chat text.
  indexManifest: MemoryIndexManifest; // Stores derived index fingerprints so stale or mismatched search state can be detected.
  episodes: EpisodicMemorySnapshot; // Persists distinct visit, journey, celebration, and milestone records independently from locations.
  geography: GeographicRegistrySnapshot; // Persists canonical country and place identities used to prevent geographic substitutions.
  narrative: NarrativeCausalSnapshot; // Persists reviewed causal relationships between episodes without duplicating the episode records.
  voices: VoiceStyleSnapshot; // Persists speaker-specific language, register, pronoun, and address rules for NPC dialogue.
  npcProfiles: NpcProfileSnapshot; // Persists source-backed NPC behavioral identity profiles.
  social: SocialGraphSnapshot;
  worldState: TemporalWorldSnapshot;
  knowledge: KnowledgeGraphSnapshot;
}

export type LegacyV5MemoryEngineSnapshot = Omit<MemoryEngineSnapshot, 'version' | 'roleplayMode'> & { version: 5 }; // Preserves v4.8 campaigns before genre/purpose metadata existed.
export type LegacyV4MemoryEngineSnapshot = Omit<MemoryEngineSnapshot, 'version' | 'worldState' | 'knowledge' | 'roleplayMode'> & { version: 4; npcProfiles: NpcProfileSnapshot | LegacyNpcProfileSnapshot; social: SocialGraphSnapshot | LegacySocialGraphSnapshot };
export type LegacyV3MemoryEngineSnapshot = Omit<MemoryEngineSnapshot, 'version' | 'npcProfiles' | 'social' | 'worldState' | 'knowledge' | 'roleplayMode'> & { version: 3 }; // Preserves the exact v4.5 snapshot shape for backward-compatible migration.

export interface LegacyV2MemoryEngineSnapshot { // Defines the v3.8 snapshot shape accepted for backward-compatible campaign loading.
  version: 2; // Identifies the snapshot schema that already contains event and geographic sidecars but not v3.9 modules.
  revision: number; // Preserves the original campaign memory revision.
  records: MemoryRecord[]; // Preserves all source-backed memory records from the previous engine version.
  indexManifest: MemoryIndexManifest; // Preserves the previous derived-index fingerprint manifest.
  episodes: EpisodicMemorySnapshot; // Preserves existing separate visit and journey records.
  geography: GeographicRegistrySnapshot; // Preserves existing canonical country and location identities.
} // Ends LegacyV2MemoryEngineSnapshot.

export interface LegacyMemoryEngineSnapshot { // Defines the v3.7 snapshot shape accepted for backward-compatible campaign loading.
  version: 1; // Identifies the original snapshot schema that did not yet contain episodic or geographic sidecars.
  revision: number; // Preserves the original campaign memory revision.
  records: MemoryRecord[]; // Preserves all source-backed memory records from the old save.
  indexManifest: MemoryIndexManifest; // Preserves the old memory index fingerprint manifest.
} // Ends LegacyMemoryEngineSnapshot.

export interface MemoryContextOptions extends MemorySearchOptions { // Extends retrieval controls with a compact prompt budget and rendering choices.
  maxItems?: number; // Caps the number of individual memory records returned to the prompt.
  tokenBudget?: number; // Caps the approximate or host-tokenized memory context size.
  countTokens?: (text: string) => number; // Accepts the roleplay model's real tokenizer when the host application can provide one.
  includeSourceLabels?: boolean; // Controls whether source IDs appear in rendered memory lines; defaults to true for auditability.
  includeStoryTime?: boolean; // Controls whether fictional-world timestamps appear in rendered memory lines; defaults to true when present.
  includeEpisodes?: boolean; // Controls whether distinct event records are retrieved alongside ordinary memory records; defaults to true.
  maxEpisodes?: number; // Caps the number of independent episodes added to the prompt after source memories are selected.
  recallFromEpisodeId?: string; // Requests a causal-memory traversal from one exact episode ID; no chain is inferred when this field is absent.
  narrativeDepth?: number; // Caps the number of causal graph hops recalled from the seed episode.
  maxNarrativeEpisodes?: number; // Caps the additional distinct event memories added by causal recall.
  semanticIndex?: SemanticRetrievalIndex; // Supplies the optional locally loaded ColBERT index; it remains outside the campaign JSON snapshot because it is a derived artifact.
  semanticQueryVectors?: SemanticQueryVectors; // Supplies query token vectors produced by the Android ONNX query encoder for this turn.
  semanticSearchOptions?: Omit<SemanticSearchOptions, 'allowedDocumentIds'>; // Tunes shortlist and result limits while preventing callers from supplying or weakening the engine's privacy allowlist.
  externalSemanticHits?: Array<{ id: string; score: number }>; // Supplies optional host-computed dense/reranked IDs; the engine still reapplies its own allowlist and geographic hard gates.
  storyTimeAnchor?: StoryTimeAnchorInput; // Supplies the active scene's fictional date/time; never substitute Date.now() or the computer's current date.
  includeTimelineContext?: boolean; // Includes nearby dated episodes when an active scene date exists, even if the user's latest line does not repeat the date.
  timelineOffsets?: number[]; // Defaults to -2,-1,0,+1,+2,+3 for day-before-yesterday through the next day after tomorrow.
  identityCharacterIds?: string[];
  activeWorldEntityIds?: string[];
  includeWorldEvolution?: boolean;
  includePlannedWorldChanges?: boolean;
} // Ends MemoryContextOptions.

export interface SemanticMemoryDocumentPayload { // Returns the exact text and trusted metadata that an offline document encoder needs for one memory record.
  text: string; // Contains title, unchanged memory text, and curated tags in the deterministic order used for document encoding.
  document: SemanticVectorDocumentInput; // Contains stable memory identity, vectors, event/place links, and country IDs for the derived semantic index.
} // Ends SemanticMemoryDocumentPayload.

export interface MemoryContextItem { // Defines one selected memory record together with its rendered prompt representation.
  id: string; // Identifies the canonical source-backed memory selected for context.
  text: string; // Returns the exact original memory text without paraphrasing.
  rendered: string; // Returns the labeled form intended for prompt injection.
  tokens: number; // Reports the measured or estimated token cost of this item.
  score: number; // Reports the original search-engine relevance score.
  importanceScore: number; // Reports deterministic memory importance independently from lexical relevance.
  finalScore: number; // Reports the combined score used to order candidate memories.
  sourceRefs: string[]; // Lists the source references retained by exact-duplicate consolidation.
  reviewStatus: MemoryRecord['reviewStatus']; // Exposes the epistemic review state so the prompt can distinguish accepted canon from candidates.
} // Ends MemoryContextItem.

export interface EpisodicContextItem { // Defines one distinct event selected for the roleplay prompt.
  id: string; // Identifies the unique episode rather than its shared location.
  title: string; // Provides the event-specific title, such as honeymoon visit or birthday celebration.
  rendered: string; // Provides a compact source-aware event representation for prompt injection.
  tokens: number; // Reports the token cost measured by the host tokenizer or local estimate.
  score: number; // Reports the deterministic event relevance score.
  placeId?: string; // Identifies the canonical location shared with other visits.
  countryId?: string; // Identifies the exact country used by geographic grounding.
  sourceMemoryIds: string[]; // Links the episode to the original memory records supporting it.
  sourceRefs: string[]; // Preserves the original lorebook or conversation references.
} // Ends EpisodicContextItem.

export interface NarrativeContextItem { // Defines one additional event recalled through an accepted causal path rather than ordinary keyword similarity.
  id: string; // Identifies the exact episode added through narrative recall.
  title: string; // Supplies the event-specific title without collapsing it into a location or another visit.
  depth: number; // Reports the number of accepted causal links from the seed episode.
  relationsFromSeed: string[]; // Lists the reviewed relationship types along the shortest path from the requested event.
  rendered: string; // Contains the source-aware event plus its explicit causal path for prompt injection.
  tokens: number; // Reports the tokenizer cost charged against the shared memory budget.
  countryId?: string; // Retains the event's canonical country identity for geographic grounding.
  sourceRefs: string[]; // Preserves the source references that support this recalled event.
} // Ends NarrativeContextItem.

export interface MemoryContextResult { // Defines the final memory, episodic, and geographic context bundle returned to the roleplay application.
  items: MemoryContextItem[]; // Contains the privacy-filtered, relevance-ranked, budgeted source-memory items.
  episodeItems: EpisodicContextItem[]; // Contains separate event memories without collapsing different visits to the same location.
  narrativeItems: NarrativeContextItem[]; // Contains additional events recalled through explicitly accepted causal links and strict access filtering.
  narrativeBlock: string; // Contains the prompt-ready event chain and the evidence-backed causal relationships between events.
  memoryBlock: string; // Contains the complete ready-to-inject memory, episode, and geographic-grounding text.
  geographicGuard: string; // Contains the exact country lock that the host should inject and later validate against generated output.
  countryLockIds: string[]; // Lists the explicit canonical country IDs grounding this response.
  tokensUsed: number; // Reports the combined token cost of source-memory and episodic context.
  tokenCountEstimated: boolean; // Indicates whether the fallback estimator was used instead of the host model's real tokenizer.
  candidatesConsidered: number; // Reports the number of filtered source-memory hits considered before budget selection.
  episodeCandidatesConsidered: number; // Reports the number of permitted episode candidates considered before budget selection.
  awareness?: MemoryAwarenessFrame; // Optionally attaches deterministic current-turn awareness for debug or prompt-template use.
  storyTimeResolution?: StoryTimeResolution; // Exposes exact fictional dates resolved from relative phrases or the active scene's nearby-day window.
  timelineDirective: string; // Gives the roleplay model an explicit scene-relative calendar map for natural NPC recall.
  retrievalDiagnostics: { lexicalEpisodeHits: number; timelineEpisodeHits: number; mergedEpisodeHits: number; temporalReferences: number; timelineDates: string[] }; // Makes temporal candidate retrieval and relative-date grounding inspectable.
  worldEvolutionBlock: string;
  knowledgeBlock: string;
  warnings: string[];
} // Ends MemoryContextResult.

export interface MemoryIngestResult { // Returns all outputs produced by one source-message ingestion operation.
  records: MemoryRecord[]; // Returns the newly created source-backed memory records.
  awareness: MemoryAwarenessFrame; // Returns the current-turn scene and attribution awareness frame.
  index: { added: string[]; updated: string[]; unchanged: string[]; removed: string[]; revision: number }; // Reports the incremental index changes for persistence and debugging.
} // Ends MemoryIngestResult.

const uniqueGeoStrings = (values: string[]): string[] => [...new Set(values.filter(Boolean))];
function storyDateFromAnchor(anchor?: StoryTimeAnchorInput): string | undefined {
  if (!anchor) return undefined;
  if (anchor.date) return anchor.date.slice(0,10);
  if (anchor.storyTime === undefined) return undefined;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone:anchor.timeZone ?? 'UTC', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date(anchor.storyTime));
    const values = Object.fromEntries(parts.map(part=>[part.type,part.value]));
    return values.year + '-' + values.month + '-' + values.day;
  } catch { return new Date(anchor.storyTime).toISOString().slice(0,10); }
}
const cloneRecord = (record: MemoryRecord): MemoryRecord => ({ ...record, lorebookStructure: record.lorebookStructure ? { ...record.lorebookStructure, participants: [...record.lorebookStructure.participants], fields: record.lorebookStructure.fields.map(field => ({ ...field })), searchTags: [...record.lorebookStructure.searchTags], extraction: { ...record.lorebookStructure.extraction }, reviewedAt: record.lorebookStructure.reviewedAt, reviewedBy: record.lorebookStructure.reviewedBy } : undefined, addresseeIds: [...record.addresseeIds], entityIds: [...record.entityIds], tags: [...record.tags], access: { ...record.access, knownBy: [...(record.access.knownBy ?? [])], witnessedBy: [...(record.access.witnessedBy ?? [])], toldTo: [...(record.access.toldTo ?? [])], factIds: [...(record.access.factIds ?? [])] }, sourceRefs: [...record.sourceRefs] }); // Returns an isolated record copy for callers and persistent snapshots.

export class RoleplayMemoryEngine { // Coordinates source memories, episodic memory, canonical geography, NPC identity, relationships, access control, indexing, and prompt-ready retrieval.
  readonly index: IncrementalMemoryIndex; // Exposes the derived lexical index for advanced host integration and snapshots.
  readonly episodes: EpisodicMemoryStore; // Stores separate story events so multiple visits to one place remain distinct.
  readonly geography: GeographicIdentityRegistry; // Stores canonical country and location identities for trip retrieval and output validation.
  readonly narrative: NarrativeCausalMemoryEngine; // Stores causal relationships over the episode ledger and recalls only accepted, accessible event chains.
  readonly voices: CharacterVoiceRegistry; // Stores each NPC's stable voice, relationship-specific register, and language competence.
  readonly npcProfiles: NpcProfileRegistry; // Stores individual, source-backed NPC personality and behavioral profiles.
  readonly social: SocialRelationshipGraph;
  readonly worldState: TemporalWorldStateEngine;
  readonly knowledge: RoleplayKnowledgeGraph;
  private records = new Map<string, MemoryRecord>(); // Stores the authoritative source-backed memory ledger independently from search postings.
  private revision = 0; // Counts successful memory-ledger mutations independently from index-internal revisions.
  private roleplayMode: RoleplayModeProfile | null = null; // Keeps presentation mode scoped to this campaign/session, not globally across the app.
  private consolidationCache?: { revision: number; similarityThreshold: number; maxComparisons: number; result: MemoryConsolidationResult; duplicateByMember: Map<string, string>; clusterById: Map<string, MemoryConsolidationResult['exactClusters'][number]> }; // Caches consolidation output and its read-only context lookups until the source-backed memory ledger changes.

  constructor(options: { index?: IncrementalMemoryIndex; searchConfig?: Partial<SearchConfig>; episodes?: EpisodicMemoryStore; geography?: GeographicIdentityRegistry; narrative?: NarrativeCausalMemoryEngine; voices?: CharacterVoiceRegistry; npcProfiles?: NpcProfileRegistry; social?: SocialRelationshipGraph; worldState?: TemporalWorldStateEngine; knowledge?: RoleplayKnowledgeGraph; roleplayMode?: RoleplayModeProfile | null } = {}) { // Allows the app to inject existing campaign stores or use a self-contained low-cost memory engine.
    this.index = options.index ?? new IncrementalMemoryIndex(new LorebookSearch(options.searchConfig)); // Creates the local lexical index when the host does not inject an existing one.
    this.episodes = options.episodes ?? new EpisodicMemoryStore(); // Creates an independent event ledger so distinct trips are never merged by venue identity.
    this.geography = options.geography ?? createCoreGeographyRegistry(); // Seeds exact Sweden, Switzerland, and Indonesia identities while allowing more countries to be registered.
    this.narrative = options.narrative ?? new NarrativeCausalMemoryEngine(this.episodes); // Connects the causal graph to this engine's authoritative episode store.
    this.voices = options.voices ?? createCoreVoiceRegistry(); // Seeds only the user-specified Satria and Pak Ujang voice rules; other NPCs require explicit profiles.
    this.npcProfiles = options.npcProfiles ?? new NpcProfileRegistry(); // Starts empty; each campaign registers its own reviewed NPC identities.
    this.social = options.social ?? new SocialRelationshipGraph();
    this.worldState = options.worldState ?? new TemporalWorldStateEngine();
    this.knowledge = options.knowledge ?? new RoleplayKnowledgeGraph();
    this.roleplayMode = options.roleplayMode ? validateRoleplayModeProfile(options.roleplayMode) : null; // Restores only a validated campaign presentation profile; old snapshots remain mode-neutral.
    this.syncWorldPlacesFromGeography();
  } // Ends constructor.

  getRoleplayMode(): RoleplayModeProfile | null { // Exposes the active campaign mode without allowing callers to mutate internal state.
    return this.roleplayMode ? { ...this.roleplayMode } : null; // Returns a detached profile copy or null for legacy/unconfigured sessions.
  }

  setRoleplayMode(profile: unknown): RoleplayModeProfile { // Applies an explicit host-selected format profile after schema validation.
    this.roleplayMode = validateRoleplayModeProfile(profile); // Rejects unsupported genre/purpose values before persistence.
    return { ...this.roleplayMode }; // Returns a detached copy for the host response.
  }

  clearRoleplayMode(): void { // Removes the current mode so a session can return to its host-defined default format.
    this.roleplayMode = null; // Does not delete campaign memories, episodes, or world state.
  }

  resolveRoleplayMode(input: RoleplayModeDetectionInput): RoleplayModeResolution { // Changes campaign mode only when the latest turn explicitly requests a different roleplay setup.
    const result = resolveCampaignRoleplayMode(this.roleplayMode, input); // Uses deterministic intent/genre signals rather than incidental fantasy or business vocabulary.
    if (result.changed && result.profile) this.roleplayMode = validateRoleplayModeProfile(result.profile); // Persists a validated replacement profile only after an explicit mode switch or clear bootstrap signal.
    const profile = this.getRoleplayMode(); // Returns the current stored profile after applying any accepted transition.
    return { ...result, profile, promptBlock: renderRoleplayModePrompt(profile) }; // Re-renders the block from the active profile so the previous genre cannot leak into the new one.
  }

  get size(): number { // Reports the number of source-backed memory records currently stored.
    return this.records.size; // Uses the authoritative ledger rather than the search engine's internal document count.
  } // Ends size.

  get currentRevision(): number { // Reports the current memory-ledger revision.
    return this.revision; // Returns the monotonic engine revision.
  } // Ends currentRevision.

  get(id: string): MemoryRecord | undefined { // Retrieves one memory by stable record ID.
    const record = this.records.get(id); // Looks up the authoritative source-backed record.
    return record ? cloneRecord(record) : undefined; // Returns a detached copy or undefined when the ID does not exist.
  } // Ends get.

  list(sourceId?: string): MemoryRecord[] { // Lists memories for source audits, migrations, persistence, and manual review tools.
    const records = sourceId ? this.index.listRecords(sourceId) : [...this.records.values()]; // Uses the incremental index's reverse source lookup for scoped reads and the authoritative ledger for complete exports.
    return records.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map(cloneRecord); // Applies stable chronological ordering and returns detached records.
  } // Ends list.

  ingest(input: MemoryIngestInput): MemoryIngestResult { // Ingests one user turn, assistant turn, lorebook passage, or curated record without modifying its source.
    if (input.episodeId && !this.episodes.get(input.episodeId)) throw new Error(`Unknown episode ID supplied to memory ingestion: ${input.episodeId}`); // Validates the event link before changing source records or index postings.
    const previousRecords = this.list(input.id); // Loads any previous segments from this source before building the new revision.
    const stableInput = input.createdAt === undefined && previousRecords.length ? { ...input, createdAt: previousRecords[0].createdAt } : input; // Reuses the original recording time when the caller re-ingests unchanged source text without supplying a timestamp.
    const created = createMemoryRecords(stableInput); // Uses the deterministic parser to create exact source-backed memory segments and an awareness frame.
    const previousIds = previousRecords.map(record => record.id); // Captures old segment IDs from the same source so edited messages can replace their prior derived records.
    const nextIds = new Set(created.records.map(record => record.id)); // Builds the complete new segment ID set for this source revision.
    this.episodes.detachMemories(previousIds); // Removes stale event links before replacing source segments, without deleting the events themselves.
    for (const oldId of previousIds) if (!nextIds.has(oldId)) this.records.delete(oldId); // Removes stale derived records for this source while preserving every other source.
    for (const record of created.records) this.records.set(record.id, cloneRecord(record)); // Saves detached copies of the new records in the authoritative memory ledger.
    const index = this.index.syncSource(input.id, created.records); // Updates only this source's changed or removed postings in the local search index.
    if (input.episodeId) this.episodes.attachMemory(input.episodeId, created.records.map(record => record.id)); // Links the new memory segments to the exact visit or event when the host supplies an episode ID.
    this.revision++; // Records one successful ingestion operation even when the indexed text was unchanged but other metadata was refreshed.
    this.consolidationCache = undefined; // Invalidates duplicate-group results because one source's content or metadata may have changed.
    return { records: created.records.map(cloneRecord), awareness: created.awareness, index }; // Returns source records, awareness, and incremental index diagnostics to the host app.
  } // Ends ingest.

  importLorebookChunks(sourceNamespace: string, chunks: Chunk[], sourceRevision?: string): { records: MemoryRecord[]; index: { added: string[]; updated: string[]; unchanged: string[]; removed: string[]; revision: number } } { // Imports a complete lorebook chunk collection as immutable canon in one incremental batch.
    if (!sourceNamespace.trim()) throw new Error('Lorebook import requires a stable source namespace.'); // Requires a namespace so chunk IDs from different files cannot collide.
    const records: MemoryRecord[] = []; // Collects all new derived memory records before changing the index.
    for (const chunk of chunks) { // Processes every pre-split lorebook chunk without reconstructing or editing the original source file.
      const sourceId = `${sourceNamespace}:${chunk.id}`; // Creates a stable unique source ID by combining the namespace with the existing chunk ID.
      const access = chunk.knowledge ? { visibility: chunk.knowledge.visibility, knownBy: chunk.knowledge.knownBy, witnessedBy: chunk.knowledge.witnessedBy, toldTo: chunk.knowledge.toldTo, factIds: chunk.knowledge.factIds, eventId: chunk.knowledge.eventId } : undefined; // Copies the source chunk's explicit knowledge metadata without inventing grants.
      const structure = structureLorebookEntry(chunk.text, chunk.title); // Extracts only source-explicit date, place, participants, category, and labelled fields without rewriting the original passage.
      const tags = [...new Set([...(chunk.keys ?? []), ...structure.searchTags])]; // Adds typed metadata tokens to the normal lexical index so structured fields participate in search and reranking.
      const created = createMemoryRecords({ id: sourceId, sourceType: 'immutable-lorebook', sourceRevision, text: chunk.text, title: chunk.title ?? structure.title, kind: 'canon', tags, lorebookStructure: structure, access, reviewStatus: 'accepted', confidence: 1, createdAt: chunk.order ?? 0, storyTime: chunk.order, segmentRecords: false }); // Preserves exact source prose while indexing deterministic structured metadata as tags.
      records.push(...created.records); // Adds the new source-backed record to the pending bulk synchronization batch.
    } // Ends lorebook chunk import loop.
    const namespacePrefix = `${sourceNamespace}:`; // Defines the exact source-ID prefix used to identify old chunks from this lorebook namespace.
    const previousIds = this.index.listRecordsBySourcePrefix(namespacePrefix).map(record => record.id); // Resolves prior records from matching source buckets instead of scanning the complete campaign memory ledger.
    const incomingIds = new Set(records.map(record => record.id)); // Builds the set of new memory IDs that should remain after the source refresh.
    const removedRecordIds = previousIds.filter(id => !incomingIds.has(id)); // Detects source chunks removed from the complete new lorebook snapshot.
    for (const record of records) this.records.set(record.id, cloneRecord(record)); // Refreshes the authoritative record ledger before synchronizing search postings.
    for (const id of removedRecordIds) this.records.delete(id); // Removes stale source records while leaving every other source namespace untouched.
    this.episodes.detachMemories(removedRecordIds); // Removes stale source links from episodic records without deleting the visits themselves.
    const index = this.index.sync(records, { removeMissing: false }); // Applies all changed/new source chunks to the derived index in one batch.
    const removed = this.index.removeMany(removedRecordIds); // Removes stale postings with one index revision rather than rebuilding the full index.
    index.removed.push(...removed); // Adds the source-level removals to the bulk synchronization report.
    index.revision = this.index.currentRevision; // Returns the final index revision after upserts and stale-source removal.
    this.revision++; // Records one successful lorebook namespace refresh in the campaign memory ledger.
    this.consolidationCache = undefined; // Invalidates duplicate-group results after the source namespace has been refreshed.
    return { records: records.map(cloneRecord), index }; // Returns all imported records and the complete added/updated/unchanged/removed report.
  } // Ends importLorebookChunks.

  replaceSource(input: MemoryIngestInput): MemoryIngestResult { // Replaces all derived segments belonging to one source message or lorebook section.
    return this.ingest(input); // Uses the normal source-scoped synchronization path, which removes stale segment IDs and inserts only changed segments.
  } // Ends replaceSource.

  updateLorebookStructure(id: string, patch: Partial<StructuredLoreEntry>, reviewedBy = 'user'): MemoryRecord {
    const existing = this.records.get(id);
    if (!existing || existing.sourceType !== 'immutable-lorebook' || !existing.lorebookStructure) {
      throw new Error('Only imported immutable lorebook entries have editable derived metadata.');
    }
    const current = existing.lorebookStructure;
    const category = patch.category ?? current.category;
    const allowedCategories = new Set(['character', 'relationship', 'event', 'location', 'organization', 'world-rule', 'object', 'general']);
    if (!allowedCategories.has(category)) throw new Error('Invalid lorebook category.');
    const title = String(patch.title ?? current.title).trim().slice(0, 120);
    if (!title) throw new Error('Lorebook entry title cannot be empty.');
    const isoDate = patch.isoDate === undefined ? current.isoDate : (patch.isoDate || undefined);
    if (isoDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(isoDate)) throw new Error('Date must use YYYY-MM-DD format.');
    const participants = (patch.participants ?? current.participants).map(value => String(value).trim()).filter(Boolean).slice(0, 40);
    const fields = (patch.fields ?? current.fields).map(field => ({
      key: String(field.key).trim().slice(0, 64),
      value: String(field.value).trim().slice(0, 420),
    })).filter(field => field.key && field.value).slice(0, 32);
    const searchTags = [...new Set((patch.searchTags ?? current.searchTags).map(value => String(value).trim()).filter(Boolean))].slice(0, 64);
    const next: StructuredLoreEntry = {
      ...current,
      ...patch,
      schemaVersion: 1,
      category,
      title,
      dateLabel: patch.dateLabel === undefined ? current.dateLabel : (patch.dateLabel || undefined),
      isoDate,
      timeLabel: patch.timeLabel === undefined ? current.timeLabel : (patch.timeLabel || undefined),
      location: patch.location === undefined ? current.location : (patch.location || undefined),
      participants,
      fields,
      searchTags,
      sourceLength: current.sourceLength,
      extraction: { ...current.extraction },
      reviewedAt: Date.now(),
      reviewedBy: String(reviewedBy || 'user').slice(0, 80),
    };
    const preservedTags = existing.tags.filter(tag => !/^(?:type|date|place|character|field):/i.test(tag));
    const structuredTags = [
      `type:${next.category}`,
      ...(next.isoDate ? [`date:${next.isoDate}`] : []),
      ...(next.location ? [`place:${next.location}`] : []),
      ...next.participants.map(name => `character:${name}`),
      ...next.fields.map(field => `field:${field.key}`),
      ...next.searchTags,
    ];
    const updated = { ...cloneRecord(existing), title: next.title, lorebookStructure: next, tags: [...new Set([...preservedTags, ...structuredTags])] };
    this.records.set(id, updated);
    this.index.upsert(updated);
    this.revision++;
    this.consolidationCache = undefined;
    return cloneRecord(updated);
  }

  setReviewStatus(id: string, reviewStatus: MemoryRecord['reviewStatus']): MemoryRecord { // Allows a reviewer or trusted application workflow to approve, dispute, reject, or archive a memory.
    const existing = this.records.get(id); // Retrieves the current record before mutating its lifecycle.
    if (!existing) throw new Error(`Unknown memory record: ${id}`); // Fails explicitly instead of silently creating a record with an accidental ID.
    const updated = { ...cloneRecord(existing), reviewStatus }; // Changes only the review state while preserving original text and all provenance.
    this.records.set(id, updated); // Saves the reviewed record in the authoritative ledger.
    this.index.upsert(updated); // Updates the derived chunk kind/fingerprint so normal retrieval immediately respects the new review state.
    this.revision++; // Records the review decision as a new memory-ledger revision.
    this.consolidationCache = undefined; // Invalidates cached groups because review status is part of the exact-duplicate scope.
    return cloneRecord(updated); // Returns a detached copy of the reviewed record.
  } // Ends setReviewStatus.

  remove(id: string): boolean { // Removes a memory from the active ledger and the derived index when the host intentionally deletes it.
    if (!this.records.has(id)) return false; // Returns false without changing state when the ID is unknown.
    this.records.delete(id); // Removes the source-backed record from the active memory ledger.
    this.episodes.detachMemories([id]); // Removes only the memory link while preserving the episode's identity and other source references.
    this.index.remove(id); // Removes the matching derived search postings.
    this.revision++; // Records the explicit removal for campaign persistence and diagnostics.
    this.consolidationCache = undefined; // Invalidates cached groups because this record no longer exists.
    return true; // Confirms that the memory was removed.
  } // Ends remove.

  removeSource(sourceId: string): string[] { // Removes every derived segment for one exact source message in a single lifecycle operation.
    const ids = this.index.listRecords(sourceId).map(record => record.id); // Uses the reverse source index to select only records owned by the requested source.
    if (ids.length === 0) return []; // Keeps unknown and already-removed sources idempotent.
    for (const id of ids) this.records.delete(id); // Removes all source segments from the authoritative ledger.
    this.episodes.detachMemories(ids); // Detaches only those source segments from episodes without deleting the episodes.
    this.index.removeMany(ids); // Removes all matching index postings in one batch.
    this.revision++; // Records one source-level deletion rather than one revision per segment.
    this.consolidationCache = undefined; // Invalidates cached duplicate groups after the source lifecycle change.
    return ids; // Returns removed segment IDs for audit and host diagnostics.
  } // Ends removeSource.

  recordEpisode(input: EpisodicMemoryInput): EpisodicMemoryRecord { // Records one distinct visit, journey, celebration, milestone, or other story occurrence.
    if (input.countryId && !this.geography.getCountry(input.countryId)) throw new Error(`Unknown country ID for episode ${input.id}: ${input.countryId}`); // Rejects misspelled or unregistered country IDs before they become canon.
    const registeredPlace = input.placeId ? this.geography.getLocation(input.placeId) : undefined; // Resolves a registered venue or region so its trusted country can fill an omitted event country.
    if (input.placeId && registeredPlace && input.countryId && registeredPlace.countryId !== input.countryId) throw new Error(`Invalid episode geography: location ${input.placeId} belongs to ${registeredPlace.countryId}, not ${input.countryId}.`); // Rejects an explicit country that contradicts the registered place hierarchy.
    const normalizedInput = registeredPlace && !input.countryId ? { ...input, countryId: registeredPlace.countryId } : input; // Fills the country only when the host supplied an exact registered place ID, never from fuzzy text.
    if (input.placeId && !registeredPlace && input.countryId) { const validation = this.geography.validateLocationCountry(input.placeId, input.countryId); if (!validation.valid) throw new Error(`Invalid episode geography: ${validation.explanation}`); } // Keeps unknown place IDs from being treated as verified place-country pairs.
    return this.episodes.record(normalizedInput); // Saves the occurrence under its own event ID while allowing other visits to reuse the same place ID.
  } // Ends recordEpisode.

  findVisits(placeId: string): EpisodicMemoryRecord[] { // Retrieves every visit event at one exact canonical location.
    return this.episodes.findVisits(placeId); // Returns separate visit IDs, purposes, occasions, and dates without location-based de-duplication.
  } // Ends findVisits.

  discoverEpisodeCandidates(options: EpisodeDiscoveryOptions = {}): EpisodicMemoryRecord[] { // Scans accepted source memories for exact registered locations plus explicit travel/occasion cues.
    const candidates = suggestEpisodeCandidates(this.list(), this.geography, options); // Uses bounded local rules to suggest separate events without calling a large model.
    return candidates.map(candidate => this.recordEpisode(candidate)); // Stores each suggestion as a review-only candidate and leaves it out of ordinary prompts until approved.
  } // Ends discoverEpisodeCandidates.

  validateGeneratedGeography(text: string, expectedCountryIds: string[], allowedAdditionalCountryIds: string[] = []): GeographicOutputValidation { // Checks a drafted NPC response against the active country's source-grounded identity.
    return this.geography.validateGeneratedText(text, expectedCountryIds, allowedAdditionalCountryIds); // Returns mismatches so the host can repair or reject a country substitution before displaying it.
  } // Ends validateGeneratedGeography.

  registerNpcProfile(profile: NpcIdentityProfile): NpcIdentityProfile { return this.npcProfiles.upsert(profile); }
  registerNpcRelationship(input: { from: string; relation: SocialRelation; to: string; source: string; confidence?: number; note?: string; validFrom?:number; id?:string }) { return this.social.addRelation(input); }
  endNpcRelationship(edgeId:string,effectiveAt:number,source:string) { return this.social.endRelation(edgeId,effectiveAt,source); }
  syncWorldPlacesFromGeography() {
    const synced: string[] = [];
    this.geography.forEachLocation(locationId => {
      if (this.worldState.hasEntity(locationId)) return;
      const location = this.geography.getLocation(locationId)!;
      this.worldState.registerEntity({
        id:location.id,
        kind:'place',
        name:location.canonicalName,
        aliases:location.aliases.map(alias=>alias.value),
        parentIds:location.parentId ? [location.parentId] : [],
        description:'Canonical geographic identity. Track changing operational or physical state as separate temporal world facts.',
        source:'geographic-registry:'+location.source,
        confidence:1,
        reviewStatus:'accepted',
      });
      synced.push(location.id);
    });
    return synced;
  }
    registerWorldEntity(input: WorldEntityInput) { return this.worldState.registerEntity(input); }
  addWorldFact(input: WorldFactInput,eventId?:string) { return this.worldState.addFact(input,eventId); }
  proposeWorldFact(input: WorldFactInput,eventId?:string) { return this.worldState.proposeFact(input,eventId); }
  reviewWorldFact(factId:string,status:WorldReviewStatus,eventId:string,source:string,timestamp?:number) { return this.worldState.reviewFact(factId,status,eventId,source,timestamp); }
  registerNpcEvolution(input: Omit<NpcProfileEvolution,'reviewStatus'|'recordedAt'> & {reviewStatus?:NpcProfileReviewStatus;recordedAt?:number}) { return this.npcProfiles.proposeEvolution(input); }
  reviewNpcEvolution(id:string,status:NpcProfileReviewStatus) { return this.npcProfiles.reviewEvolution(id,status); }
  private validateKnowledgeStoryTime(time:string|number,label:string): void {
    const timestamp=typeof time==='number' ? time : Date.parse(time);
    if (!Number.isFinite(timestamp)) throw new Error(label+' requires a parseable fictional story timestamp.');
  }
  recordKnowledgeEvent(input:Omit<KnowledgeEventInput,'time'> & {time:string|number}) {
    this.validateKnowledgeStoryTime(input.time,'A knowledge event');
    return this.knowledge.registerEvent(input);
  }
  recordKnowledgeWitness(eventId:string,characterId:string,factIds:string[] = []) { return this.knowledge.recordWitness(eventId,characterId,factIds); }
  recordKnowledgeUtterance(input:Omit<KnowledgeUtteranceInput,'time'> & {time:string|number}) {
    this.validateKnowledgeStoryTime(input.time,'A knowledge utterance');
    return this.knowledge.recordUtterance(input);
  }
  recordKnowledgeTelling(fromCharacterId:string,toCharacterId:string,eventId:string,factIds:string[],evidence:string|undefined,viaEventId:string) {
    if (viaEventId === eventId) throw new Error('A telling must reference a separate conversation/utterance event, not the original event being told.');
    const sourceEvent=this.knowledge.toJSON().events.find(event=>event.id===viaEventId);
    if (!sourceEvent || sourceEvent.time === undefined) throw new Error('A telling requires a separately registered conversation/utterance event with a fictional story timestamp.');
    this.validateKnowledgeStoryTime(sourceEvent.time,'A telling event');
    return this.knowledge.recordTelling(fromCharacterId,toCharacterId,eventId,factIds,evidence,viaEventId);
  }
  recordKnowledgeReport(input: Omit<Parameters<RoleplayKnowledgeGraph['recordReport']>[0],'time'> & {time:string|number}) {
    this.validateKnowledgeStoryTime(input.time,'A knowledge report');
    return this.knowledge.recordReport(input);
  }
  recordKnowledgeRumor(input: Omit<Parameters<RoleplayKnowledgeGraph['recordRumor']>[0],'time'> & {time:string|number}) {
    this.validateKnowledgeStoryTime(input.time,'A knowledge rumor');
    return this.knowledge.recordRumor(input);
  }
  recordKnowledgeInference(input: Omit<Parameters<RoleplayKnowledgeGraph['recordInference']>[0],'time'> & {time:string|number}) {
    this.validateKnowledgeStoryTime(input.time,'A knowledge inference');
    return this.knowledge.recordInference(input);
  }
  buildNpcIdentityDirective(characterId: string, asOf?:number): string { return [this.npcProfiles.renderForCharacter(characterId,asOf), this.social.renderForCharacter(characterId,asOf), this.knowledge.renderKnowledgeForCharacter(characterId)].join('\n\n'); }

  buildVoiceDirective(input: VoiceResolutionInput): VoiceDirective { // Builds the exact speaker-specific voice prompt before the roleplay model generates an NPC reply.
    return this.voices.resolve(input); // Uses the curated voice profile and explicit scene context rather than the current region's dominant language.
  } // Ends buildVoiceDirective.

  validateGeneratedVoice(text: string, input: VoiceResolutionInput): VoiceValidationResult { // Checks one NPC dialogue segment for prohibited pronouns and explicitly prohibited language markers.
    return this.voices.validateOutput(text, input); // Reuses the same speaker, target, and scene rule that was used to construct the voice prompt.
  } // Ends validateGeneratedVoice.

  recordCausalLink(input: CausalMemoryInput): CausalMemoryLink { // Proposes a causal relationship between two already recorded narrative episodes.
    return this.narrative.addLink(input); // Keeps new links as candidates by default until a trusted reviewer confirms the relationship.
  } // Ends recordCausalLink.

  reviewCausalLink(linkId: string, decision: 'accepted' | 'disputed' | 'rejected', reviewerId: string, note?: string): CausalMemoryLink { // Applies an explicit review decision to a proposed causal relationship.
    return this.narrative.reviewLink(linkId, decision, reviewerId, note); // Prevents unreviewed causal guesses from entering ordinary narrative recall.
  } // Ends reviewCausalLink.

  recallNarrative(seedEpisodeId: string, options: NarrativeRecallOptions = {}): NarrativeRecallResult { // Retrieves accepted causes and consequences for one seed event under the requested NPC knowledge perspective.
    return this.narrative.recallFromEpisode(seedEpisodeId, options); // Applies event-access filtering before traversing the causal graph.
  } // Ends recallNarrative.

  analyzeTurn(input: Omit<MemoryAwarenessInput, 'text'> & { text: string }): MemoryAwarenessFrame { // Builds awareness for a current turn without storing it as durable memory.
    return buildMemoryAwareness(input); // Delegates parsing and explicit-attribution checks to the deterministic awareness module.
  } // Ends analyzeTurn.

  private getConsolidationContext(options: { similarityThreshold?: number; maxComparisons?: number } = {}) { // Builds or reuses the revision-scoped consolidation data needed internally by context assembly.
    const similarityThreshold = options.similarityThreshold ?? 0.88; // Uses the same default threshold as public consolidation.
    const maxComparisons = options.maxComparisons ?? 10_000; // Keeps the review-only similarity scan bounded.
    const cached = this.consolidationCache;
    if (cached?.revision === this.revision && cached.similarityThreshold === similarityThreshold && cached.maxComparisons === maxComparisons) return cached; // Reuses internal consolidation and lookup maps while the source ledger is unchanged.
    const result = consolidateMemories(this.list(), { similarityThreshold, maxComparisons }); // Rebuilds only after a source-backed memory mutation or option change.
    const duplicateByMember = new Map<string, string>(); // Maps every exact-duplicate member to its display cluster once per ledger revision.
    const clusterById = new Map<string, MemoryConsolidationResult['exactClusters'][number]>(); // Provides direct access to cluster provenance during prompt assembly.
    for (const cluster of result.exactClusters) {
      clusterById.set(cluster.id, cluster);
      for (const memberId of cluster.memberRecordIds) duplicateByMember.set(memberId, cluster.id);
    }
    const next = { revision: this.revision, similarityThreshold, maxComparisons, result, duplicateByMember, clusterById };
    this.consolidationCache = next; // Stores the result and both lookup maps behind the same source-ledger revision.
    return next;
  } // Ends getConsolidationContext.

  consolidate(options: { similarityThreshold?: number; maxComparisons?: number } = {}): MemoryConsolidationResult { // Reports exact duplicate groups and possible near-duplicates without rewriting or deleting them.
    const { result } = this.getConsolidationContext(options); // Reuses internal consolidation while keeping the public result detached.
    return { ...result, exactClusters: result.exactClusters.map(cluster => ({ ...cluster, memberRecordIds: [...cluster.memberRecordIds], sourceRefs: [...cluster.sourceRefs] })), potentialDuplicates: result.potentialDuplicates.map(pair => ({ ...pair })) }; // Returns detached arrays so callers cannot corrupt cached source metadata or context lookups.
  } // Ends consolidate.

  search(query: string, options: MemorySearchOptions = {}): MemorySearchHit[] { // Searches current memories through the incremental index with lifecycle and per-character access filtering.
    return this.index.search(query, { ...options, knowledgeGraph:options.knowledgeGraph ?? this.knowledge }); // Delegates to the shared search engine, which applies strict permission checks before relevance ranking.
  } // Ends search.

  getSemanticTextForMemory(memoryId: string): string { // Returns the exact deterministic title/text/tag sequence that the document encoder must use when building or refreshing this memory's semantic vectors.
    const record = this.get(memoryId); // Resolves the source-backed record so stale or deleted IDs cannot be encoded accidentally.
    if (!record) throw new Error(`Cannot prepare semantic text for unknown memory record: ${memoryId}`); // Fails before tokenization when the caller holds an outdated memory ID.
    return semanticTextForMemory(record.title, record.text, record.tags); // Returns a derived retrieval string without editing the original lorebook or conversation text.
  } // Ends getSemanticTextForMemory.

  createSemanticDocumentPayload(memoryId: string, vectors: number[][], scoringMask?: boolean[]): SemanticMemoryDocumentPayload { // Prepares one source-backed memory for offline ColBERT document encoding without storing or modifying its original lorebook text.
    const record = this.get(memoryId); // Resolves the authoritative memory record so derived vectors always use an existing stable memory ID.
    if (!record) throw new Error(`Cannot encode unknown memory record: ${memoryId}`); // Rejects stale IDs before any document vectors are generated or indexed.
    const sourceText = this.getSemanticTextForMemory(memoryId); // Reuses the exact documented encoder input string while keeping the original sourceText and text fields untouched.
    const mentionedCountryIds = this.geography.findCountryMentions(sourceText).map(mention => mention.countryId); // Extracts only exact registered country aliases from the selected memory text.
    const locationCountryId = record.locationId ? this.geography.getLocation(record.locationId)?.countryId : undefined; // Adds the country only when the host has supplied an already registered location ID.
    const episodeCountryId = record.episodeId ? this.episodes.get(record.episodeId)?.countryId : undefined; // Adds the country of the exact linked episode when the memory text omits the destination name.
    const countryIds = uniqueGeoStrings([...mentionedCountryIds, locationCountryId ?? '', episodeCountryId ?? '']); // Deduplicates trusted geographic anchors without guessing from semantic similarity.
    return { text: sourceText, document: { id: record.id, vectors, scoringMask, countryIds, episodeId: record.episodeId, locationId: record.locationId, sourceRevision: record.sourceRevision } }; // Returns a separate vector-index payload and exact encoder text tied to the canonical source record.
  } // Ends createSemanticDocumentPayload.

  searchWithSemantic(query: string, queryVectors: SemanticQueryVectors, semanticIndex: SemanticRetrievalIndex, options: MemorySearchOptions = {}, semanticOptions: Omit<SemanticSearchOptions, 'allowedDocumentIds'> = {}): MemorySearchHit[] { // Fuses ColBERT and BM25F while applying the same hard access, lifecycle, and geographic filters to both candidate lists.
    const safeOptions = { ...options, knowledgeGraph:options.knowledgeGraph ?? this.knowledge };
     const allowedDocumentIds = this.index.getEligibleRecordIds(safeOptions); // Obtains the authoritative fail-closed allowlist from the same lifecycle and knowledge rules used by lexical retrieval.
    if (allowedDocumentIds.size === 0) return []; // Returns no results when no source memory is eligible for the current NPC perspective or review policy.
    const locationMentions = this.geography.findLocationMention(query); // Resolves exact registered cities and venues before semantic retrieval so their country scope is known.
    const queryCountryIds = uniqueGeoStrings([...this.geography.findCountryMentions(query).map(mention => mention.countryId), ...locationMentions.map(location => location.countryId)]); // Builds the explicit canonical country lock from exact country names and registered location mentions.
    const lexicalHits = this.search(query, safeOptions).filter(hit => this.matchesCountryScope(hit.memory, queryCountryIds)); // Keeps lexical results only when their exact country metadata is compatible with the active query.
    const semanticHits = semanticIndex.search(queryVectors, { ...semanticOptions, allowedDocumentIds, allowedCountryIds: queryCountryIds.length ? new Set(queryCountryIds) : semanticOptions.allowedCountryIds, requireCountryMetadata: queryCountryIds.length > 0 || semanticOptions.requireCountryMetadata }); // Runs centroid shortlist and MaxSim only on authorized IDs and requires exact geographic anchors for country-scoped queries.
    const safeSemanticHits = semanticHits.filter(hit => { const record = this.get(hit.id); return Boolean(record && allowedDocumentIds.has(hit.id) && this.matchesCountryScope(record, queryCountryIds)); }); // Rechecks source-backed memory and exact country metadata after vector lookup so stale or mismatched derived entries cannot leak.
    const fused = reciprocalRankFuseSources([{ source: 'bm25f', hits: lexicalHits.map(hit => ({ id: hit.id, score: hit.score })) }, { source: 'colbert', hits: safeSemanticHits.map(hit => ({ id: hit.id, score: hit.score })) }]); // Combines only the already filtered candidate lists using reciprocal rank fusion.
    const lexicalById = new Map(lexicalHits.map(hit => [hit.id, hit])); // Preserves original BM25F diagnostics for candidates found by both retrieval methods.
    const semanticById = new Map(safeSemanticHits.map(hit => [hit.id, hit])); // Preserves ColBERT scores for diagnostics and future learning-to-rank features.
    const emptyFeatures: Features = { lex: 0, vec: 0, ent: 0, key: 0, phrase: 0, prox: 0, rec: 0, cont: 0, place: 0, tprox: 0, age: 0, future: 0, kind: 0 }; // Supplies an explicit zero-valued feature record when a candidate came only from semantic retrieval.
    return fused.flatMap(item => { const memory = this.get(item.id); if (!memory || !allowedDocumentIds.has(item.id) || !this.matchesCountryScope(memory, queryCountryIds)) return []; const lexical = lexicalById.get(item.id); const semantic = semanticById.get(item.id); const importanceScore = lexical?.importanceScore ?? scoreMemoryImportance(memory, { activeEntityIds: options.activeEntityIds, now: options.wallClockNow }); const finalScore = item.rrfScore + importanceScore * 0.0001; return [{ id: item.id, score: item.rrfScore, features: lexical?.features ?? emptyFeatures, fusion: { rrfScore: item.rrfScore, sources: item.sources, ranks: item.ranks }, memory, importanceScore, finalScore }]; }).sort((left, right) => right.finalScore - left.finalScore || left.id.localeCompare(right.id)); // Returns detached source records ordered by fused rank, with importance used only as a tiny stable tie-break rather than overriding retrieval relevance.
  } // Ends searchWithSemantic.

  searchWithExternalSemantic(query: string, externalHits: Array<{ id: string; score: number }>, options: MemorySearchOptions = {}): MemorySearchHit[] {
    const safeOptions = { ...options, knowledgeGraph: options.knowledgeGraph ?? this.knowledge };
    const allowedDocumentIds = this.index.getEligibleRecordIds(safeOptions);
    if (allowedDocumentIds.size === 0 || externalHits.length === 0) return [];
    const locationMentions = this.geography.findLocationMention(query);
    const queryCountryIds = uniqueGeoStrings([...this.geography.findCountryMentions(query).map(mention => mention.countryId), ...locationMentions.map(location => location.countryId)]);
    const lexicalHits = this.search(query, safeOptions).filter(hit => this.matchesCountryScope(hit.memory, queryCountryIds));
    const safeExternalHits = externalHits
      .filter(hit => allowedDocumentIds.has(hit.id) && Number.isFinite(hit.score))
      .filter(hit => { const record = this.get(hit.id); return Boolean(record && this.matchesCountryScope(record, queryCountryIds)); })
      .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id));
    const fused = reciprocalRankFuseSources([
      { source: 'bm25f', hits: lexicalHits.map(hit => ({ id: hit.id, score: hit.score })) },
      { source: 'embeddinggemma-qwen', hits: safeExternalHits.map(hit => ({ id: hit.id, score: hit.score })) },
    ]);
    const lexicalById = new Map(lexicalHits.map(hit => [hit.id, hit]));
    const emptyFeatures: Features = { lex: 0, vec: 0, ent: 0, key: 0, phrase: 0, prox: 0, rec: 0, cont: 0, place: 0, tprox: 0, age: 0, future: 0, kind: 0 };
    return fused.flatMap(item => {
      const memory = this.get(item.id);
      if (!memory || !allowedDocumentIds.has(item.id) || !this.matchesCountryScope(memory, queryCountryIds)) return [];
      const lexical = lexicalById.get(item.id);
      const importanceScore = lexical?.importanceScore ?? scoreMemoryImportance(memory, { activeEntityIds: options.activeEntityIds, now: options.wallClockNow });
      return [{
        id: item.id,
        score: item.rrfScore,
        features: lexical?.features ?? emptyFeatures,
        fusion: { rrfScore: item.rrfScore, sources: item.sources, ranks: item.ranks },
        memory,
        importanceScore,
        finalScore: item.rrfScore + importanceScore * 0.0001,
      }];
    }).sort((left, right) => right.finalScore - left.finalScore || left.id.localeCompare(right.id));
  }

  getEligibleMemoryIds(options: MemorySearchOptions = {}): Set<string> {
    return this.index.getEligibleRecordIds({ ...options, knowledgeGraph: options.knowledgeGraph ?? this.knowledge });
  }

  private matchesCountryScope(record: MemoryRecord, allowedCountryIds: string[]): boolean { // Prevents a memory about another country from entering a prompt that explicitly names one destination.
    if (!allowedCountryIds.length) return true; // Leaves ordinary retrieval unchanged when the current query does not establish a country.
    const textToCheck = [record.title ?? '', record.text, record.tags.join(' ')].join(' '); // Checks the memory's own title, exact content, and curated tags without reading unrelated source sections.
    const textCountryIds = this.geography.findCountryMentions(textToCheck).map(mention => mention.countryId); // Resolves only exact canonical country names and registered aliases from this memory.
    const registeredLocationCountry = record.locationId ? this.geography.getLocation(record.locationId)?.countryId : undefined; // Uses an explicit canonical location link when the host has already resolved one.
    const linkedEpisodeCountry = record.episodeId ? this.episodes.get(record.episodeId)?.countryId : undefined; // Uses the country of a linked visit event when the memory text itself omits the destination name.
    const memoryCountryIds = uniqueGeoStrings([...textCountryIds, registeredLocationCountry ?? '', linkedEpisodeCountry ?? '']); // Combines every trusted country signal attached to this one memory record.
    return memoryCountryIds.length === 0 || memoryCountryIds.every(countryId => allowedCountryIds.includes(countryId)); // Keeps unlocated generic memories but excludes any record that explicitly belongs to a different country.
  } // Ends matchesCountryScope.

  buildContext(query: string, options: MemoryContextOptions = {}, awareness?: MemoryAwarenessFrame): MemoryContextResult {
    this.syncWorldPlacesFromGeography(); // Selects permission-filtered source memories, distinct episodes, and explicit geographic grounding for one roleplay turn.
    const queryStoryTime = options.storyTimeAnchor ? resolveStoryTimeText(query, options.storyTimeAnchor) : undefined; // Resolves relative phrases against the active fictional scene, never the real clock.
    const hasExplicitTemporalReference = Boolean(queryStoryTime?.references.length); // Distinguishes a question about a named date from ordinary scene context.
    const nearbyTimeline = options.storyTimeAnchor && !hasExplicitTemporalReference && options.includeTimelineContext !== false ? resolveStoryTimeOffsets(options.timelineOffsets ?? [-2, -1, 0, 1, 2, 3], options.storyTimeAnchor) : undefined; // Prepares a bounded nearby-day window so an NPC can recall recent events without the user restating the date.
    const storyTimeResolution = hasExplicitTemporalReference ? queryStoryTime : nearbyTimeline ?? queryStoryTime; // Uses exact query dates when supplied and otherwise the active-scene timeline window.
    const timelineRanges = storyTimeResolution?.references.map(reference => reference.range) ?? []; // Converts resolved fictional dates into exact day intervals for event retrieval.
    const timelineDirective = storyTimeResolution ? renderStoryTimeDirective(storyTimeResolution, options.storyTimeAnchor?.sceneId) : ''; // Renders the scene-relative calendar map as a compact model instruction.
    const storyTimestamp = options.storyTimeAnchor?.storyTime ?? (options.storyTimeAnchor?.date ? new Date(options.storyTimeAnchor.date).getTime() : undefined);
    const storyDate = storyDateFromAnchor(options.storyTimeAnchor);
    const queryLocationMentions = this.geography.findLocationMention(query); // Resolves exact registered venues, cities, and regions mentioned in the query before episode retrieval.
    const queryLocationIds = uniqueGeoStrings(queryLocationMentions.map(location => location.id)); // Keeps the canonical IDs of every exact location phrase found in the current turn.
    const allowedEpisodePlaceIds = this.geography.expandLocationDescendants(queryLocationIds); // Includes trusted child locations so a query for Bali can retrieve an event recorded at a villa inside Bali.
    const queryCountryIds = uniqueGeoStrings([...this.geography.findCountryMentions(query).map(mention => mention.countryId), ...queryLocationMentions.map(location => location.countryId)]); // Locks both explicitly named countries and the countries of exact registered query locations.
    const retrievalOptions = { ...options, knowledgeGraph:options.knowledgeGraph ?? this.knowledge, knowledgeAsOf:storyTimestamp };
    const hasExternalSemanticInput = Boolean(options.externalSemanticHits?.length); // Checks for host-generated EmbeddingGemma/Qwen candidate scores without making the native runtime mandatory.
    const hasSemanticInput = Boolean(options.semanticIndex && options.semanticQueryVectors); // Checks that both a loaded ColBERT index and current-turn query vectors are available before enabling that optional path.
    const retrievedHits = hasExternalSemanticInput ? this.searchWithExternalSemantic(query, options.externalSemanticHits!, retrievalOptions) : hasSemanticInput ? this.searchWithSemantic(query, options.semanticQueryVectors!, options.semanticIndex!, retrievalOptions, options.semanticSearchOptions) : this.search(query, retrievalOptions); // Uses the selected optional on-device semantic lane, while every lane shares the same lexical and hard-permission checks.
    const hits = queryCountryIds.length ? retrievedHits.filter(hit => this.matchesCountryScope(hit.memory, queryCountryIds)) : retrievedHits; // Applies a second hard country-identity filter after BM25/semantic retrieval so a Switzerland memory cannot accompany a Sweden query.
    const { result: consolidation, duplicateByMember, clusterById } = this.getConsolidationContext(); // Reuses revision-scoped duplicate membership and provenance lookups without cloning or rebuilding them on every turn.
    const bestByGroup = new Map<string, MemorySearchHit>(); // Stores the highest-ranked allowed source memory for each exact duplicate group.
    for (const hit of hits) { const group = duplicateByMember.get(hit.id) ?? hit.id; const current = bestByGroup.get(group); if (!current || hit.finalScore > current.finalScore) bestByGroup.set(group, hit); } // Keeps one display representative for exact duplicate source text only.
    const candidates = [...bestByGroup.values()].sort((a, b) => b.finalScore - a.finalScore || a.id.localeCompare(b.id)); // Orders allowed source memories deterministically by final retrieval score.
    const countTokens = options.countTokens ?? estimateTokens; // Uses the host model tokenizer when available and otherwise uses the documented local estimate.
    const tokenCountEstimated = !options.countTokens; // Records whether memory and episode token counts are estimates rather than exact model-tokenizer values.
    const tokenBudget = Math.max(0, Math.floor(options.tokenBudget ?? Number.MAX_SAFE_INTEGER)); // Normalizes the combined context token budget.
    const maxItems = Math.max(0, Math.floor(options.maxItems ?? 20)); // Caps ordinary source-memory items to keep the prompt compact.
    const maxEpisodes = Math.max(0, Math.floor(options.maxEpisodes ?? 6)); // Allows several separate episodes to be returned even when they share one venue.
    const items: MemoryContextItem[] = []; // Collects accepted source-memory items within the shared token budget.
    const episodeItems: EpisodicContextItem[] = []; // Collects distinct event items separately from canonical places and general facts.
    const warnings = [...(awareness?.warnings ?? [])]; // Carries speaker, audience, recognition, and future-intention warnings into the final context result.
    if ((options.semanticIndex && !options.semanticQueryVectors) || (!options.semanticIndex && options.semanticQueryVectors)) warnings.push('Semantic retrieval was requested incompletely; BM25F fallback was used because both semanticIndex and semanticQueryVectors are required.'); // Makes an incomplete Android model integration visible instead of silently implying ColBERT was active.
    if (hits.length < retrievedHits.length) warnings.push(`Geographic identity filter excluded ${retrievedHits.length - hits.length} source-memory candidates from a different country.`); // Makes country-based exclusions visible to diagnostics instead of silently changing BM25 results.
    let tokensUsed = 0; // Tracks the token cost already consumed by source memories and episodic context.
    for (const hit of candidates) { // Considers source-memory candidates from highest to lowest retrieval score.
      if (items.length >= maxItems) break; // Stops once the ordinary memory item cap is reached.
      const rendered = renderMemoryForPrompt(hit.memory, { includeSource: options.includeSourceLabels !== false, includeTime: options.includeStoryTime !== false }); // Adds epistemic and provenance labels without rewriting the source wording.
      const tokens = countTokens(rendered); // Measures the rendered source memory using the configured tokenizer.
      if (tokensUsed + tokens > tokenBudget) continue; // Skips an oversized item while allowing smaller later records to fit.
      const clusterId = duplicateByMember.get(hit.id); // Resolves the exact-duplicate source group for this selected memory.
      const cluster = clusterId ? clusterById.get(clusterId) : undefined; // Retrieves original source references in constant time instead of rescanning every duplicate cluster.
      items.push({ id: hit.id, text: hit.memory.text, rendered, tokens, score: hit.score, importanceScore: hit.importanceScore, finalScore: hit.finalScore, sourceRefs: cluster?.sourceRefs ?? [...hit.memory.sourceRefs], reviewStatus: hit.memory.reviewStatus }); // Adds the selected source-backed item and preserves its original wording and provenance.
      tokensUsed += tokens; // Updates the shared context token count after accepting this memory.
    } // Ends source-memory budget selection.
    const episodeSearchBase = { placeIds: allowedEpisodePlaceIds.length ? allowedEpisodePlaceIds : undefined, countryIds: queryCountryIds.length ? queryCountryIds : undefined, perspectiveCharacterIds: options.perspectiveCharacterIds, strictKnowledge: options.strictKnowledge, includeCandidates: options.includeCandidates, includeDisputed: options.includeDisputed, storyTimeAnchor: options.storyTimeAnchor, limit: Math.max(maxEpisodes * 6, maxEpisodes) }; // Shares geography, character knowledge, review state, and candidate caps across both retrieval lanes.
    const lexicalEpisodeHits = options.includeEpisodes === false || hasExplicitTemporalReference ? [] : this.episodes.search({ ...episodeSearchBase, query }); // Keeps ordinary query matching when no explicit date was requested; explicit relative-date queries are not diluted by unrelated events.
    const timelineEpisodeHits = options.includeEpisodes === false || !timelineRanges.length ? [] : this.episodes.search({ ...episodeSearchBase, query: hasExplicitTemporalReference ? query : '', storyTimeRanges: timelineRanges }); // Retrieves events on the requested date or nearby timeline days, including legacy records with only a human-readable timeLabel.
    const mergedEpisodes = new Map<string, typeof timelineEpisodeHits[number]>(); // Deduplicates only the same event ID, never separate visits to the same place.
    for (const hit of [...lexicalEpisodeHits, ...timelineEpisodeHits]) { const existing = mergedEpisodes.get(hit.episode.id); mergedEpisodes.set(hit.episode.id, existing ? { ...hit, score: Math.max(existing.score, hit.score), matchedFields: [...new Set([...existing.matchedFields, ...hit.matchedFields])] } : hit); } // Keeps the strongest score and every match explanation for each distinct event.
    const episodeHits = [...mergedEpisodes.values()].sort((a, b) => b.score - a.score || (a.episode.startTime ?? a.episode.storyTime ?? a.episode.createdAt) - (b.episode.startTime ?? b.episode.storyTime ?? b.episode.createdAt) || a.episode.id.localeCompare(b.episode.id)).slice(0, Math.max(maxEpisodes * 4, maxEpisodes)); // Orders temporal and lexical candidates deterministically before context budgeting.
    for (const hit of episodeHits) { // Adds episodic facts after ordinary memories while respecting the same total context token budget.
      if (episodeItems.length >= maxEpisodes) break; // Stops once the configured independent episode count is reached.
      const country = hit.episode.countryId ? this.geography.getCountry(hit.episode.countryId) : undefined; // Resolves a canonical country display name only through the geographic identity registry.
      const baseRendered = renderEpisodeForPrompt(hit.episode, country?.canonicalName); // Renders the event separately from its place so repeated visits remain distinguishable.
      const matchedStoryDate = storyTimeResolution?.references.find(reference => { const eventStart = hit.episode.startTime ?? hit.episode.storyTime; if (eventStart !== undefined) return eventStart >= reference.range.startInclusive && eventStart < reference.range.endExclusive || hit.episode.endTime !== undefined && eventStart < reference.range.endExclusive && hit.episode.endTime > reference.range.startInclusive; if (!hit.episode.timeLabel || !options.storyTimeAnchor) return false; return resolveStoryTimeText(hit.episode.timeLabel, options.storyTimeAnchor).references.some(labelReference => labelReference.targetDate === reference.targetDate); }); // Associates the episode with the exact day window that admitted it, including legacy human-readable date labels.
      const relativeLabel = matchedStoryDate?.offsetDays === -2 ? 'day before yesterday / kemarin lusa' : matchedStoryDate?.offsetDays === -1 ? 'yesterday / kemarin' : matchedStoryDate?.offsetDays === 0 ? 'today / hari ini' : matchedStoryDate?.offsetDays === 1 ? 'tomorrow / besok' : matchedStoryDate?.offsetDays === 2 ? 'day after tomorrow / lusa' : matchedStoryDate?.offsetDays === 3 ? 'next day after tomorrow' : matchedStoryDate ? 'explicit calendar date' : undefined; // Uses a stable bilingual label for common relative-day references without guessing beyond the resolved offset.
      const rendered = matchedStoryDate ? baseRendered + `\nTimeline relation: ${relativeLabel}; date ${matchedStoryDate.targetDate} relative to active scene ${storyTimeResolution?.anchorDate ?? 'unknown'}.` : baseRendered; // Tells the model why this episode is relevant to the current scene's calendar.
      const tokens = countTokens(rendered); // Measures the episode with the same tokenizer used for source memories.
      if (tokensUsed + tokens > tokenBudget) continue; // Skips the event if it would exceed the shared prompt memory budget.
      episodeItems.push({ id: hit.episode.id, title: hit.episode.title, rendered, tokens, score: hit.score, placeId: hit.episode.placeId, countryId: hit.episode.countryId, sourceMemoryIds: [...hit.episode.sourceMemoryIds], sourceRefs: [...hit.episode.sourceRefs] }); // Adds the unique event ID and its source links without merging other visits at the same location.
      tokensUsed += tokens; // Updates shared token usage after accepting the episodic memory.
    } // Ends episodic context selection.
    const narrativeItems: NarrativeContextItem[] = []; // Collects separate events reached through the accepted causal graph without duplicating ordinary episode hits.
    let narrativeBlock = ''; // Holds the rendered causal chain only when the host explicitly supplies a seed episode ID.
    if (options.recallFromEpisodeId) { // Runs causal recall only when the application explicitly identifies the current narrative event.
      const recall = this.narrative.recallFromEpisode(options.recallFromEpisodeId, { perspectiveCharacterIds: options.perspectiveCharacterIds, strictKnowledge: options.strictKnowledge, direction: 'both', maxDepth: options.narrativeDepth ?? 3, maxEpisodes: options.maxNarrativeEpisodes ?? 8 }); // Uses the same NPC perspective as ordinary event retrieval and defaults to bounded bidirectional recall.
      warnings.push(...recall.warnings); // Exposes inaccessible seeds or missing causal neighbors instead of hiding the reason recall is empty.
      const alreadyIncluded = new Set(episodeItems.map(item => item.id)); // Prevents the same event from consuming the prompt budget twice when ordinary search already selected it.
      for (const hit of recall.hits) { // Adds each accessible causal neighbor as an independent event memory.
        if (alreadyIncluded.has(hit.episode.id)) continue; // Skips events already rendered by the ordinary episode retrieval path.
        const country = hit.episode.countryId ? this.geography.getCountry(hit.episode.countryId) : undefined; // Resolves a country display name only through the canonical geographic registry.
        const baseRendered = renderEpisodeForPrompt(hit.episode, country?.canonicalName); // Reuses the lossless event renderer so the causal layer does not rewrite source-backed event facts.
        const relations = hit.path.map(link => link.relation); // Extracts only accepted causal relation labels from the shortest path to this event.
        const rendered = `${baseRendered}\nCausal distance from seed: ${hit.depth}; accepted path relations: ${relations.join(' -> ') || 'seed event'}.`; // Labels the connection explicitly so the model does not mistake sequence for cause.
        const tokens = countTokens(rendered); // Measures causal-event text with the same tokenizer used by the rest of the memory context.
        if (tokensUsed + tokens > tokenBudget) continue; // Skips the item when it would exceed the shared memory budget.
        narrativeItems.push({ id: hit.episode.id, title: hit.episode.title, depth: hit.depth, relationsFromSeed: relations, rendered, tokens, countryId: hit.episode.countryId, sourceRefs: [...hit.episode.sourceRefs] }); // Stores the exact event identity, causal path labels, and source references for diagnostics.
        alreadyIncluded.add(hit.episode.id); // Prevents alternate causal routes from adding the same event more than once.
        tokensUsed += tokens; // Charges the causal memory against the same budget as ordinary memories and episodes.
      } // Ends causal event selection.
      const includedIds = new Set(alreadyIncluded); // Limits causal relationship rendering to events that actually fit the shared context token budget.
      const budgetedRecall: NarrativeRecallResult = { ...recall, hits: recall.hits.filter(hit => includedIds.has(hit.episode.id)), links: recall.links.filter(link => includedIds.has(link.fromEpisodeId) && includedIds.has(link.toEpisodeId)) }; // Removes graph nodes and edges that were excluded by the token budget before prompt rendering.
      const titleById = new Map(budgetedRecall.hits.map(hit => [hit.episode.id, hit.episode.title])); // Resolves only event titles from the already selected recall result for concise relationship labels.
      const causalLines = budgetedRecall.links.map(link => `- ${titleById.get(link.fromEpisodeId) ?? link.fromEpisodeId} -[${link.relation}]-> ${titleById.get(link.toEpisodeId) ?? link.toEpisodeId}`); // Describes each reviewed directed edge without dumping events that failed token selection.
      const causalCandidate = causalLines.length ? ['NARRATIVE RECALL (accepted, evidence-backed links only):', ...causalLines, 'RULE: Chronology alone is not causation. Do not invent causes, consequences, or memories beyond these accepted links and selected event records.'].join('\n') : ''; // Builds the minimum relationship-only prompt block when at least one accepted edge connects selected events.
      const causalTokens = causalCandidate ? countTokens(causalCandidate) : 0; // Measures the causal relationship explanation separately so it cannot bypass the shared context budget.
      if (causalCandidate && tokensUsed + causalTokens <= tokenBudget) { narrativeBlock = causalCandidate; tokensUsed += causalTokens; } else if (causalCandidate) warnings.push('Causal relationship labels were omitted because the remaining memory token budget could not fit them.'); // Includes edge labels only when they fit; each event's own path labels remain available on its rendered item.
    } // Ends optional narrative recall.
    const episodeCountryIds = [...episodeItems.map(item => item.countryId), ...narrativeItems.map(item => item.countryId)].filter((id): id is string => Boolean(id)); // Collects country identities from ordinary and causally recalled events.
    const countryLockIds = uniqueGeoStrings([...queryCountryIds, ...episodeCountryIds]); // Combines explicit current-query country names and all selected event countries into the active grounding set.
    const geographicGuard = this.geography.renderCountryLock(countryLockIds); // Builds an exact country instruction so the model is told not to replace Sweden with Switzerland or vice versa.
    if (geographicGuard) warnings.push('A geographic country lock was generated; validate the final model response with validateGeneratedGeography before displaying it.'); // Reminds the host application that prompt grounding must be followed by deterministic output validation.
    if (options.strictKnowledge && !(options.perspectiveCharacterIds?.length)) warnings.push('Strict knowledge mode was requested without a perspective character; no source memory or episode can be exposed until the active NPC ID is supplied.'); // Warns when strict privacy intentionally fails closed due to missing speaker identity.
    if (tokenCountEstimated) warnings.push('Memory and episode token usage is approximate because the host model tokenizer was not supplied.'); // Makes token-budget uncertainty visible to the app developer.
    const sections: string[] = []; // Collects independent prompt sections without conflating facts and episodic memories.
    if (timelineDirective) sections.push(timelineDirective); // Supplies the active fictional date and resolved relative-day map before event memories are interpreted.
    if (items.length) sections.push(['ROLEPLAY MEMORY (source-backed; preserve epistemic labels):', ...items.map(item => `- ${item.rendered}`)].join('\n')); // Adds accepted source-memory records when any were selected.
    if (episodeItems.length) sections.push(['EPISODIC MEMORIES (each bullet is a separate event; the same place may have multiple visits):', ...episodeItems.map(item => `- ${item.rendered}`)].join('\n')); // Adds visit-specific events so honeymoon and birthday memories remain separate.
    if (narrativeBlock) sections.push(narrativeBlock); // Adds only the explicitly requested, accepted, and perspective-authorized causal memory chain.
    if (geographicGuard) sections.push(geographicGuard); // Adds canonical country identity instructions whenever the query or retrieved events establish a country.
    const identityIds=[...new Set([...(options.perspectiveCharacterIds ?? []), ...(options.identityCharacterIds ?? [])])];
    const identitySections = identityIds.flatMap(id => [this.npcProfiles.renderForCharacter(id,storyTimestamp), this.social.renderForCharacter(id,storyTimestamp)]);
    if (identitySections.length) sections.push(['NPC IDENTITY & RELATIONSHIPS (stable identity plus accepted time-valid changes):', ...identitySections].join('\n\n'));

    const activeEntityIds=[...(options.activeWorldEntityIds ?? []),...identityIds];
    const worldEvolutionBlock=options.includeWorldEvolution === false ? '' : [
      this.worldState.renderEvolutionContext({asOf:storyTimestamp,asOfDate:storyDate,entityIds:activeEntityIds,queryText:query,includePlanned:options.includePlannedWorldChanges}),
      renderEnvironmentalGroundingContext(this.worldState,{asOf:storyTimestamp,locationIds:activeEntityIds,queryText:query}),
    ].filter(Boolean).join('\n\n');
    if (worldEvolutionBlock) {
      const cost=countTokens(worldEvolutionBlock);
      if(tokensUsed+cost<=tokenBudget){sections.push(worldEvolutionBlock);tokensUsed+=cost;}
      else warnings.push('World evolution context was omitted because the remaining memory token budget could not fit it.');
    }
    const knowledgeSections=(options.perspectiveCharacterIds ?? []).map(id=>this.knowledge.renderKnowledgeForCharacter(id,storyTimestamp));
    const knowledgeBlock=knowledgeSections.length ? knowledgeSections.join('\n\n') : '';
    if(knowledgeBlock){
      const cost=countTokens(knowledgeBlock);
      if(tokensUsed+cost<=tokenBudget){sections.push(knowledgeBlock);tokensUsed+=cost;}
      else warnings.push('NPC knowledge provenance was omitted because the remaining memory token budget could not fit it.');
    }
    const memoryBlock = sections.length ? sections.join('\n\n') : 'ROLEPLAY MEMORY: No permitted, reviewed, matching source memory or episode is available.';
    const retrievalDiagnostics = { lexicalEpisodeHits: lexicalEpisodeHits.length, timelineEpisodeHits: timelineEpisodeHits.length, mergedEpisodeHits: episodeHits.length, temporalReferences: queryStoryTime?.references.length ?? 0, timelineDates: timelineRanges.map(range => range.date) }; // Exposes candidate counts and exact queried dates for retrieval evaluation and regression analysis.
    if (options.storyTimeAnchor && !options.storyTimeAnchor.date && options.storyTimeAnchor.storyTime === undefined && !options.storyTimeAnchor.timeLabel) warnings.push('Timeline retrieval was not anchored because the host did not supply the active scene date or fictional timestamp.'); // Makes missing host clock metadata visible instead of silently falling back to the real date.
    if (storyTimeResolution?.unresolved.length) warnings.push(...storyTimeResolution.warnings); // Surfaces unresolved date references so the host can correct scene metadata rather than accepting a guessed date.
    return { items, episodeItems, narrativeItems, narrativeBlock, memoryBlock, geographicGuard, countryLockIds, tokensUsed, tokenCountEstimated, candidatesConsidered: candidates.length, episodeCandidatesConsidered: episodeHits.length, awareness, storyTimeResolution, timelineDirective, retrievalDiagnostics, worldEvolutionBlock, knowledgeBlock, warnings };
  } // Ends buildContext.

  toJSON(): MemoryEngineSnapshot {
    return { version:6, roleplayMode:this.getRoleplayMode(), revision:this.revision, records:this.list(), indexManifest:this.index.toManifest(), episodes:this.episodes.toJSON(), geography:this.geography.toJSON(), narrative:this.narrative.toJSON(), voices:this.voices.toJSON(), npcProfiles:this.npcProfiles.toJSON(), social:this.social.toJSON(), worldState:this.worldState.toJSON(), knowledge:this.knowledge.toJSON() };
  }

  static fromJSON(snapshot: MemoryEngineSnapshot | LegacyV5MemoryEngineSnapshot | LegacyV4MemoryEngineSnapshot | LegacyV3MemoryEngineSnapshot | LegacyV2MemoryEngineSnapshot | LegacyMemoryEngineSnapshot): RoleplayMemoryEngine {
    if (snapshot.indexManifest.version !== 1) throw new Error(`Unsupported memory-index manifest version: ${String(snapshot.indexManifest.version)}`); // Validates the derived-index manifest schema independently from the campaign snapshot schema.
    const restoredIndex = IncrementalMemoryIndex.fromRecords(snapshot.records, snapshot.indexManifest); // Rebuilds searchable postings from authoritative records and verifies their fingerprints.
    const episodes = 'episodes' in snapshot ? EpisodicMemoryStore.fromJSON(snapshot.episodes) : new EpisodicMemoryStore(); // Restores existing v3.8/v3.9 event identities or creates an empty store for v3.7 saves.
    const geography = 'geography' in snapshot ? GeographicIdentityRegistry.fromJSON(snapshot.geography) : createCoreGeographyRegistry(); // Restores curated countries and places or seeds the default registry for v3.7 saves.
    const voices = 'voices' in snapshot ? CharacterVoiceRegistry.fromJSON(snapshot.voices) : createCoreVoiceRegistry(); // Restores curated v3.9 voices or seeds only the explicit built-in Satria and Pak Ujang profiles for older saves.
    const narrative = 'narrative' in snapshot ? NarrativeCausalMemoryEngine.fromJSON(snapshot.narrative, episodes) : new NarrativeCausalMemoryEngine(episodes);
    const npcProfiles = 'npcProfiles' in snapshot && snapshot.npcProfiles ? NpcProfileRegistry.fromJSON(snapshot.npcProfiles) : new NpcProfileRegistry();
    const social = 'social' in snapshot && snapshot.social ? SocialRelationshipGraph.fromJSON(snapshot.social) : new SocialRelationshipGraph();
    const worldState = 'worldState' in snapshot && snapshot.worldState ? TemporalWorldStateEngine.fromJSON(snapshot.worldState) : new TemporalWorldStateEngine();
    const knowledge = 'knowledge' in snapshot && snapshot.knowledge ? RoleplayKnowledgeGraph.fromJSON(snapshot.knowledge) : new RoleplayKnowledgeGraph();
    const roleplayMode = 'roleplayMode' in snapshot && snapshot.roleplayMode ? validateRoleplayModeProfile(snapshot.roleplayMode) : null; // Adds no inferred mode to v1-v5 saves; a session remains neutral until its user or host selects one.
    const engine = new RoleplayMemoryEngine({ index: restoredIndex, episodes, geography, voices, narrative, npcProfiles, social, worldState, knowledge, roleplayMode });
    for (const record of snapshot.records) engine.records.set(record.id, cloneRecord(record)); // Restores every source-backed memory including candidate, disputed, rejected, and archived history.
    engine.revision = snapshot.revision; // Restores the campaign-level memory revision after source/index verification succeeds.
    return engine; // Returns the restored engine only after all persisted identities and index manifests have been validated.
  } // Ends fromJSON.
} // Ends RoleplayMemoryEngine.
