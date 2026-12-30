/** v3.8 Episodic Memory: stores distinct story events separately from reusable places, people, and objects. */ // Explains the module boundary so an integration agent does not merge event identity with entity identity.

import type { MemoryAccess, MemoryRecord, MemoryReviewStatus } from './memoryIntelligence'; // Reuses source-memory text, review states, and per-character access without creating another privacy model.
import type { GeographicIdentityRegistry } from './geographicIdentity'; // Uses registered location identities so event extraction never guesses which place a phrase refers to.
import { resolveStoryTimeText } from './relativeStoryTime'; // Resolves human-written event date labels against the active fictional scene when no numeric timestamp was stored.
import type { StoryTimeAnchorInput, StoryTimeRange } from './relativeStoryTime'; // Reuses scene-anchored calendar-day windows and the active-scene date contract.

export type EpisodeKind = 'visit' | 'journey' | 'celebration' | 'conversation' | 'milestone' | 'incident' | 'other'; // Classifies a remembered occurrence without changing the canonical identity of its location.
export type EpisodeStatus = 'planned' | 'active' | 'completed' | 'cancelled' | 'unknown'; // Separates intentions from events that have actually happened.

export interface EpisodicMemoryRecord { // Defines one unique occurrence even when another episode has the same location and participants.
  id: string; // Supplies a unique event ID; never derive this ID from placeId alone.
  kind: EpisodeKind; // Identifies the kind of occurrence, such as a visit or birthday celebration.
  title: string; // Stores a concise caller-authored event title without rewriting the underlying source text.
  placeId?: string; // Links the occurrence to a canonical place ID while allowing the same place to host many events.
  placeName?: string; // Preserves the source-backed display name of the place for prompt rendering and search.
  countryId?: string; // Links the occurrence to a canonical country ID so country identity can be locked during generation.
  purpose?: string; // Stores why the characters went there, such as honeymoon or a birthday celebration.
  occasion?: string; // Stores the specific occasion without conflating it with the place or the trip itself.
  participants: string[]; // Lists only character IDs explicitly supplied by the host application.
  startTime?: number; // Stores the fictional-world start time as Unix milliseconds when the host has an authoritative timestamp.
  endTime?: number; // Stores the fictional-world end time as Unix milliseconds when the host has an authoritative timestamp.
  timeLabel?: string; // Preserves human-readable timing such as 'honeymoon' when no exact date is available.
  status: EpisodeStatus; // Prevents a planned trip from being presented as a completed visit.
  reviewStatus: MemoryReviewStatus; // Keeps dialogue-derived candidate events out of accepted canon until approved.
  access: MemoryAccess; // Stores explicit character access grants independently from who merely appears in the scene.
  confidence: number; // Records confidence in the event evidence separately from memory importance.
  tags: string[]; // Stores curated search terms such as 'honeymoon', 'birthday', or 'Bali'.
  sourceMemoryIds: string[]; // Links the event to exact memory records while preserving those records independently.
  sourceRefs: string[]; // Retains the original lorebook section or chat-message references supporting this event.
  createdAt: number; // Records when this event record entered the memory engine.
  storyTime?: number; // Stores the story-world time independently from the real-world database timestamp.
  notes?: string; // Stores optional curator notes without changing sourceText in linked memory records.
  evidenceText?: string; // Preserves the exact sentence that triggered an automatically suggested event candidate.
} // Ends EpisodicMemoryRecord.

export interface EpisodicMemoryInput extends Omit<EpisodicMemoryRecord, 'participants' | 'tags' | 'sourceMemoryIds' | 'sourceRefs' | 'access' | 'confidence' | 'createdAt' | 'reviewStatus' | 'status'> { // Defines the smaller validated input accepted when creating or updating an event.
  participants?: string[]; // Allows an empty participant list when the source does not identify everyone who attended.
  tags?: string[]; // Allows optional curated retrieval tags.
  sourceMemoryIds?: string[]; // Allows the caller to attach existing source-backed memory records at creation time.
  sourceRefs?: string[]; // Allows explicit lorebook or conversation provenance to be recorded.
  access?: MemoryAccess; // Allows only host-confirmed visibility, witnesses, and recipients to be recorded.
  confidence?: number; // Allows a trusted extractor or curator to supply evidence confidence.
  createdAt?: number; // Allows deterministic imports and tests to preserve original ingestion time.
  reviewStatus?: MemoryReviewStatus; // Allows explicit approval, dispute, or rejection from the host app.
  status?: EpisodeStatus; // Defaults to unknown rather than assuming that an event is complete.
} // Ends EpisodicMemoryInput.

export interface EpisodeSearchOptions { // Defines deterministic filtering and ranking controls for event retrieval.
  query?: string; // Supplies the natural-language question or latest roleplay turn used to match event details.
  placeId?: string; // Restricts results to one canonical location while preserving every separate visit there.
  placeIds?: string[]; // Restricts results to a set of exact canonical locations and registered descendants of a queried region.
  countryId?: string; // Restricts results to one canonical country, preventing Sweden and Switzerland from being mixed.
  countryIds?: string[]; // Restricts results to several explicitly allowed countries for a user-requested comparison query.
  participantIds?: string[]; // Restricts results to events involving the explicitly identified character IDs.
  status?: EpisodeStatus[]; // Restricts results to planned, active, completed, cancelled, or unknown events.
  perspectiveCharacterIds?: string[]; // Supplies every NPC that must be allowed to know the episode in a shared prompt.
  strictKnowledge?: boolean; // Enables fail-closed event access filtering whenever the caller is generating NPC dialogue.
  includeCandidates?: boolean; // Explicitly allows unreviewed candidate events for review tools rather than ordinary prompts.
  includeDisputed?: boolean; // Explicitly allows disputed events for audit tools rather than ordinary prompts.
  storyTimeRanges?: StoryTimeRange[]; // Restricts retrieval to events overlapping one or more resolved fictional calendar days.
  storyTimeAnchor?: StoryTimeAnchorInput; // Allows a source-backed label such as 'Sunday 12th' to be resolved against the current scene date when no numeric event timestamp exists.
  limit?: number; // Caps returned events while keeping distinct event IDs separate.
} // Ends EpisodeSearchOptions.

export interface EpisodeSearchHit { // Returns one independently ranked event without collapsing events at the same location.
  episode: EpisodicMemoryRecord; // Returns the complete detached source-backed event record.
  score: number; // Returns an explainable normalized lexical and metadata relevance score.
  matchedFields: string[]; // Explains whether the match came from place, purpose, occasion, title, participants, or tags.
} // Ends EpisodeSearchHit.

export interface EpisodicMemorySnapshot { // Defines the JSON representation saved with the campaign memory state.
  version: 1; // Identifies the episodic store schema independently from the main memory-index schema.
  records: EpisodicMemoryRecord[]; // Stores all events and their provenance without merging separate occurrences.
} // Ends EpisodicMemorySnapshot.

const normalizeEpisodeText = (value: string): string => value.normalize('NFKC').toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' '); // Normalizes search text for exact phrase and token comparisons without fuzzy country substitution.
const episodeQueryStopWords = new Set(['a', 'an', 'and', 'are', 'at', 'did', 'do', 'during', 'for', 'from', 'had', 'has', 'have', 'how', 'in', 'is', 'it', 'of', 'on', 'our', 'the', 'their', 'there', 'this', 'to', 'was', 'we', 'what', 'when', 'where', 'who', 'with', 'you', 'your', 'di', 'dan', 'dari', 'ke', 'ketika', 'kita', 'mereka', 'pada', 'saat', 'saya', 'itu', 'ini', 'yang']); // Removes common Indonesian and English function words so a generic question word such as 'during' cannot select one particular occasion.
const uniqueEpisodeStrings = (values: string[] | undefined): string[] => [...new Set((values ?? []).map(value => value.trim()).filter(Boolean))]; // Removes empty and duplicate IDs or tags while preserving their first-seen order.
const copyEpisode = (record: EpisodicMemoryRecord): EpisodicMemoryRecord => ({ ...record, participants: [...record.participants], tags: [...record.tags], sourceMemoryIds: [...record.sourceMemoryIds], sourceRefs: [...record.sourceRefs], access: { ...record.access, knownBy: [...(record.access.knownBy ?? [])], witnessedBy: [...(record.access.witnessedBy ?? [])], toldTo: [...(record.access.toldTo ?? [])], factIds: [...(record.access.factIds ?? [])] } }); // Returns a detached event including every nested access and provenance list.

export function renderEpisodeForPrompt(record: EpisodicMemoryRecord, countryName?: string): string { // Renders one distinct episode with event identity, purpose, place, and epistemic status for prompt injection.
  const lines = [`[${record.status.toUpperCase()} ${record.kind.toUpperCase()}] ${record.title}`, `Place: ${record.placeName ?? record.placeId ?? 'Unknown place'}`]; // Starts with a unique event title and a separately identified canonical place.
  if (countryName) lines.push(`Country: ${countryName}`); // Adds a country name only when the geographic registry resolved its canonical ID.
  if (record.purpose) lines.push(`Purpose: ${record.purpose}`); // Keeps the reason for this visit distinct from the place itself.
  if (record.occasion) lines.push(`Occasion: ${record.occasion}`); // Preserves event-specific details such as a honeymoon or birthday celebration.
  if (record.timeLabel) lines.push(`Story period: ${record.timeLabel}`); // Preserves a human-readable period when no exact date is recorded.
  if (record.participants.length) lines.push(`Participants: ${record.participants.join(', ')}`); // Lists only explicitly registered character IDs rather than guessing who attended.
  if (record.startTime !== undefined) lines.push(`Story start: ${new Date(record.startTime).toISOString()}`); // Emits a stable timestamp only when the host supplied one.
  if (record.evidenceText) lines.push(`Source excerpt: ${record.evidenceText}`); // Shows the exact source sentence behind an event candidate instead of inventing a paraphrase.
  if (record.sourceRefs.length) lines.push(`Sources: ${record.sourceRefs.join(', ')}`); // Keeps the original lorebook or conversation references visible for auditing.
  lines.push(`Evidence: ${record.reviewStatus}; confidence ${record.confidence.toFixed(2)}`); // Preserves review state and confidence so candidates are not presented as unquestionable canon.
  return lines.join(' | '); // Produces one compact event line that cannot be confused with another visit to the same place.
} // Ends renderEpisodeForPrompt.

function explicitlyKnownByAll(record: EpisodicMemoryRecord, perspectiveIds: string[]): boolean { // Applies a conservative event-level knowledge gate when no graph grant is supplied.
  if (perspectiveIds.length === 0) return false; // Fails closed when the calling application has not identified the active NPC perspective.
  if (record.access.visibility === 'public') return true; // Allows only events explicitly marked public by trusted source metadata.
  if (record.access.visibility === 'narrator-only' || record.access.visibility === undefined) return false; // Blocks narrator-only and unclassified events in strict NPC mode.
  return perspectiveIds.every(id => record.access.knownBy?.includes(id) || record.access.witnessedBy?.includes(id) || record.access.toldTo?.includes(id)); // Requires every NPC sharing the prompt to have an explicit grant or direct witness/told record.
} // Ends explicitlyKnownByAll.

interface EpisodeRecordSearchContext { // Stores normalized searchable fields for one immutable internal episode record.
  placeTokens: Set<string>; // Keeps venue words separate from event-specific words.
  fields: Array<{ name: string; value: string; tokens: string[] }>; // Holds normalized phrases and unique field tokens reused across queries.
} // Ends EpisodeRecordSearchContext.

const episodeRecordSearchCache = new WeakMap<EpisodicMemoryRecord, EpisodeRecordSearchContext>(); // Caches derived text only for private immutable-by-replacement ledger records.

function getEpisodeRecordSearchContext(record: EpisodicMemoryRecord): EpisodeRecordSearchContext { // Prepares event field normalization once per stored record object.
  const cached = episodeRecordSearchCache.get(record); // Uses object identity because all ledger updates replace the stored record object.
  if (cached) return cached; // Reuses the normalized fields while this exact internal record remains in the ledger.
  const placeTokens = new Set(normalizeEpisodeText(record.placeName ?? '').split(' ').filter(token => token.length > 1)); // Separates venue words from event-purpose words so a place brand cannot impersonate an occasion.
  const rawFields: [string, string][] = [['title', record.title], ['place', record.placeName ?? ''], ['purpose', record.purpose ?? ''], ['occasion', record.occasion ?? ''], ['timeLabel', record.timeLabel ?? ''], ['tags', record.tags.join(' ')]]; // Reads searchable source fields once for the new immutable record.
  const fields = rawFields.map(([name, rawValue]) => { // Normalizes each event field only when this record first participates in a search.
    const value = normalizeEpisodeText(rawValue); // Preserves exact normalized phrase matching for this field.
    const tokens = [...new Set(value.split(' ').filter(token => token.length > 1 && (name === 'place' || !placeTokens.has(token))))]; // Preserves the existing unique-token and location-exclusion rules.
    return { name, value, tokens }; // Stores the derived phrase and token view for later query scoring.
  });
  const prepared = { placeTokens, fields }; // Keeps the prepared search representation separate from authoritative event data.
  episodeRecordSearchCache.set(record, prepared); // WeakMap lifetime follows the internal record object and needs no manual deletion.
  return prepared; // Returns a reusable query-independent view of this episode.
} // Ends getEpisodeRecordSearchContext.

interface EpisodeQueryContext { // Holds query-only normalization shared by every candidate event in one search.
  rawText: string; // Preserves the exact original query for explicit participant-ID substring matching.
  normalizedText: string; // Stores the normalized full query used for exact-phrase matching.
  tokens: string[]; // Stores unique query tokens after function-word removal, preserving their deterministic order.
  tokenSet: Set<string>; // Provides allocation-light membership checks while scoring each event field.
} // Ends EpisodeQueryContext.

function createEpisodeQueryContext(query: string): EpisodeQueryContext { // Prepares the query once rather than repeating the same normalization for every episode.
  const normalizedText = normalizeEpisodeText(query); // Normalizes the caller's query once before phrase and token matching.
  const tokens = [...new Set(normalizedText.split(' ').filter(token => token.length > 1 && !episodeQueryStopWords.has(token)))]; // Removes empty, one-character, and common function words so generic phrasing cannot masquerade as an event occasion.
  return { rawText: query, normalizedText, tokens, tokenSet: new Set(tokens) }; // Returns immutable-by-convention query evidence for this one event search.
} // Ends createEpisodeQueryContext.

function scoreEpisode(record: EpisodicMemoryRecord, queryContext: EpisodeQueryContext): { score: number; matchedFields: string[] } { // Computes an explainable local score without a generative model or semantic-vector dependency.
  const normalizedQuery = queryContext.normalizedText; // Reuses the shared normalized query for exact-phrase matching.
  const queryTokens = queryContext.tokens; // Reuses the shared query tokens for every field of every candidate event.
  const recordContext = getEpisodeRecordSearchContext(record); // Reuses normalized phrases and field tokens prepared for this immutable event record.
  const nonPlaceQueryTokenCount = queryTokens.filter(token => !recordContext.placeTokens.has(token)).length; // Computes the denominator shared by all event-specific fields once per candidate episode.
  const matchedFields: string[] = []; // Collects each matching field for diagnostics and explainability.
  let score = 0; // Starts with no relevance until an event field matches the query.
  for (const field of recordContext.fields) { // Scores each independently normalized field without merging its meaning into the place identity.
    if (!field.value) continue; // Skips optional fields that were not supplied by the source.
    const exactPhrase = normalizedQuery.includes(field.value) && field.value.length > 2; // Detects a complete field phrase inside the query without using fuzzy country matching.
    const fieldQueryTokenCount = field.name === 'place' ? queryTokens.length : nonPlaceQueryTokenCount; // Uses the full query-token count for venue matching and the location-excluded count for event-specific fields.
    const overlap = fieldQueryTokenCount ? field.tokens.filter(token => queryContext.tokenSet.has(token)).length / fieldQueryTokenCount : 0; // Uses constant-time token membership while preserving the same intersection and denominator.
    const fieldWeight = field.name === 'place' ? 0.34 : field.name === 'purpose' || field.name === 'occasion' ? 0.28 : field.name === 'title' ? 0.22 : field.name === 'timeLabel' ? 0.18 : 0.12; // Gives place and event purpose strong but separate retrieval contributions.
    if (exactPhrase || overlap > 0) matchedFields.push(field.name); // Records the field that supplied evidence for this result.
    score += (exactPhrase ? fieldWeight : 0) + overlap * fieldWeight; // Rewards exact phrases and token overlap without treating one venue as one event.
  } // Ends the event-field scoring loop.
  const participantMatches = record.participants.filter(id => queryContext.rawText.includes(id)).length; // Matches participant IDs only when the host query includes the explicit canonical ID.
  if (participantMatches > 0) { matchedFields.push('participants'); score += Math.min(0.12, participantMatches * 0.06); } // Adds a small participant relevance lift without resolving names from arbitrary text.
  return { score: Math.max(0, Math.min(1, score)), matchedFields }; // Returns a bounded score and its exact evidence fields.
} // Ends scoreEpisode.

export interface EpisodeDiscoveryOptions { // Defines conservative local event-extraction controls for already indexed source memories.
  sourceTypes?: MemoryRecord['sourceType'][]; // Restricts extraction to approved source categories, defaulting to lorebook and manual sources.
  maxCandidates?: number; // Caps work for very large corpora so discovery remains predictable on ordinary hardware.
  includeUnreviewedSources?: boolean; // Allows candidate source memories only when a review workflow explicitly requests them.
} // Ends EpisodeDiscoveryOptions.

function stableEpisodeCandidateId(sourceId: string, offset: number, locationId: string, cue: string): string { // Creates a repeatable candidate ID so rescanning unchanged lorebook text does not duplicate candidates.
  let hash = 2166136261; // Starts a 32-bit FNV-1a hash for a dependency-free deterministic identifier.
  const value = `${sourceId}|${offset}|${locationId}|${cue}`; // Combines the source sentence position, canonical place, and event cue into one candidate identity.
  for (let index = 0; index < value.length; index++) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } // Hashes every code unit without requiring crypto, network access, or a large model.
  return `episode:candidate:${(hash >>> 0).toString(16).padStart(8, '0')}`; // Returns a stable event-candidate ID for repeatable imports and updates.
} // Ends stableEpisodeCandidateId.

export function suggestEpisodeCandidates(records: MemoryRecord[], geography: GeographicIdentityRegistry, options: EpisodeDiscoveryOptions = {}): EpisodicMemoryInput[] { // Suggests separate event candidates from source text only when a registered place and an explicit occasion cue both exist.
  const allowedSources = new Set(options.sourceTypes ?? ['immutable-lorebook', 'manual']); // Defaults to trusted lorebook and manually curated material rather than model-generated dialogue.
  const candidates: EpisodicMemoryInput[] = []; // Collects review-only event suggestions without changing the source memories.
  const limit = Math.max(0, options.maxCandidates ?? 5000); // Caps discovery work for large memory libraries.
  const sentencePattern = /[^.!?\n]+(?:[.!?]|$)/gu; // Splits on sentence boundaries while preserving each exact source excerpt.
  for (const memory of records) { // Examines each source-backed memory record independently.
    if (!allowedSources.has(memory.sourceType)) continue; // Skips assistant output and ordinary chat unless the caller explicitly enables those sources.
    if (memory.reviewStatus === 'rejected' || memory.reviewStatus === 'archived' || memory.reviewStatus === 'disputed') continue; // Avoids deriving new event candidates from records already rejected, archived, or disputed.
    if (memory.reviewStatus === 'candidate' && !options.includeUnreviewedSources) continue; // Requires explicit opt-in before extracting events from unreviewed source memories.
    for (const match of memory.text.matchAll(sentencePattern)) { // Processes each sentence so multiple visits in one chunk can become separate event candidates.
      if (candidates.length >= limit) return candidates; // Stops as soon as the configured candidate cap is reached.
      const evidenceText = match[0].trim(); // Preserves the exact sentence that supplies the event evidence.
      if (!evidenceText) continue; // Skips empty sentence fragments.
      const locations = geography.findLocationMention(evidenceText); // Resolves only exact registered place names and aliases in this source sentence.
      if (locations.length !== 1) continue; // Skips missing or ambiguous places instead of guessing which venue the event refers to.
      const location = locations[0]; // Uses the single exact location resolved from the sentence.
      const specialCues = [{ cue: /\b(?:honeymoon|bulan madu)\b/iu, kind: 'visit' as const, title: 'Honeymoon visit', purpose: 'honeymoon', occasion: 'honeymoon' }, { cue: /\b(?:birthday|ulang tahun)\b/iu, kind: 'celebration' as const, title: 'Birthday celebration', purpose: 'family birthday celebration', occasion: /\b(?:sixth|6th|keenam|ke-6)\b/iu.test(evidenceText) ? 'sixth birthday' : 'birthday' }]; // Defines a short reviewed vocabulary for high-confidence occasions without pretending to understand arbitrary narrative semantics.
      const matchedSpecial = specialCues.filter(item => item.cue.test(evidenceText)); // Finds explicit honeymoon or birthday cues that distinguish visits to the same place.
      const genericTravelCue = /\b(?:trip|journey|travel|holiday|vacation|escape|visit|visited|berkunjung|mengunjungi|liburan|perjalanan|menginap|pergi ke)\b/iu.test(evidenceText); // Detects general travel language only when no more specific occasion cue exists.
      const selectedCues = matchedSpecial.length ? matchedSpecial : genericTravelCue ? [{ kind: 'journey' as const, title: 'Travel event', purpose: 'travel', occasion: undefined, cue: /(?:)/u }] : []; // Prefers event-specific cues so 'honeymoon trip' becomes one event rather than a duplicate generic trip.
      for (const cue of selectedCues) { // Creates one candidate per distinct explicit occasion found in the same source sentence.
        if (candidates.length >= limit) return candidates; // Enforces the discovery cap even when one sentence describes several occasions.
        const offset = (match.index ?? 0) + Math.max(0, match[0].indexOf(evidenceText)); // Anchors the candidate to the exact source sentence offset.
        const cueName = cue.kind === 'visit' ? 'honeymoon' : cue.kind === 'celebration' ? cue.occasion ?? 'birthday' : 'travel'; // Builds the event ID from the selected occasion rather than the venue alone.
        const planned = /\b(?:will visit|plan to visit|planning to visit|akan berkunjung|berencana mengunjungi|rencana perjalanan)\b/iu.test(evidenceText); // Detects clear future-plan wording without treating every mention of travel as a completed event.
        candidates.push({ id: stableEpisodeCandidateId(memory.id, offset, location.id, cueName), kind: cue.kind, title: `${cue.title} at ${location.canonicalName}`, placeId: location.id, placeName: location.canonicalName, countryId: location.countryId, purpose: cue.purpose, occasion: cue.occasion, participants: [], timeLabel: undefined, status: planned ? 'planned' : 'unknown', reviewStatus: 'candidate', access: { ...memory.access, knownBy: [...(memory.access.knownBy ?? [])], witnessedBy: [...(memory.access.witnessedBy ?? [])], toldTo: [...(memory.access.toldTo ?? [])], factIds: [...(memory.access.factIds ?? [])] }, confidence: Math.min(0.8, memory.confidence), tags: ['auto-detected', 'review-required', cueName], sourceMemoryIds: [memory.id], sourceRefs: [...memory.sourceRefs], createdAt: memory.createdAt, storyTime: memory.storyTime, notes: 'Automatically suggested from an exact registered place name and an explicit event cue. Review the participants, timing, status, and occasion before accepting.', evidenceText }); // Saves a review-only candidate that keeps its source excerpt and does not infer participants or completion.
      } // Ends event-cue candidate creation.
    } // Ends sentence scan.
  } // Ends source-memory scan.
  return candidates; // Returns deterministic review suggestions without altering or approving the underlying source memory.
} // Ends suggestEpisodeCandidates.

export class EpisodicMemoryStore { // Stores distinct story occurrences and indexes them independently from people, places, and object identities.
  private records = new Map<string, EpisodicMemoryRecord>(); // Keeps each occurrence under its own unique event ID.
  private episodeIdsByMemory = new Map<string, Set<string>>(); // Maps each source memory directly to the episodes that reference it for targeted lifecycle cleanup.

  private linkMemory(episodeId: string, memoryId: string): void { // Adds one exact episode-memory edge to the reverse lookup.
    let episodeIds = this.episodeIdsByMemory.get(memoryId); // Reads the bucket for this source memory.
    if (!episodeIds) { episodeIds = new Set<string>(); this.episodeIdsByMemory.set(memoryId, episodeIds); } // Creates a bucket only when the first episode references this memory.
    episodeIds.add(episodeId); // Records the episode ID without duplicating existing links.
  } // Ends linkMemory.

  private unlinkMemory(episodeId: string, memoryId: string): void { // Removes one exact episode-memory edge from the reverse lookup.
    const episodeIds = this.episodeIdsByMemory.get(memoryId); // Reads only the bucket for this source memory.
    if (!episodeIds) return; // Keeps repeated detach operations idempotent.
    episodeIds.delete(episodeId); // Removes the episode from this memory's reverse references.
    if (episodeIds.size === 0) this.episodeIdsByMemory.delete(memoryId); // Removes empty buckets to keep the derived index compact.
  } // Ends unlinkMemory.

  get size(): number { // Reports how many unique episode records are stored.
    return this.records.size; // Uses event count rather than counting unique places.
  } // Ends size.

  record(input: EpisodicMemoryInput): EpisodicMemoryRecord { // Adds or updates exactly one occurrence using the caller's stable event ID.
    if (!input.id.trim()) throw new Error('An episode requires a stable unique event ID.'); // Rejects events that cannot be linked, updated, or rolled back safely.
    if (!input.title.trim()) throw new Error('An episode requires a descriptive title.'); // Requires a human-readable label so same-place visits can be distinguished in context.
    if (input.confidence !== undefined && (input.confidence < 0 || input.confidence > 1)) throw new Error('Episode confidence must be between zero and one.'); // Rejects invalid confidence values before mutating storage.
    if (input.startTime !== undefined && input.endTime !== undefined && input.endTime < input.startTime) throw new Error('Episode endTime cannot precede startTime.'); // Prevents impossible event intervals from entering temporal retrieval.
    const record: EpisodicMemoryRecord = { ...input, kind: input.kind, title: input.title.trim(), participants: uniqueEpisodeStrings(input.participants), tags: uniqueEpisodeStrings(input.tags), sourceMemoryIds: uniqueEpisodeStrings(input.sourceMemoryIds), sourceRefs: uniqueEpisodeStrings(input.sourceRefs), access: { visibility: input.access?.visibility, knownBy: uniqueEpisodeStrings(input.access?.knownBy), witnessedBy: uniqueEpisodeStrings(input.access?.witnessedBy), toldTo: uniqueEpisodeStrings(input.access?.toldTo), factIds: uniqueEpisodeStrings(input.access?.factIds), eventId: input.access?.eventId }, confidence: input.confidence ?? 0.65, createdAt: input.createdAt ?? Date.now(), reviewStatus: input.reviewStatus ?? 'candidate', status: input.status ?? 'unknown' }; // Builds the complete occurrence with conservative defaults instead of assuming that every imported event is accepted or completed.
    const previous = this.records.get(record.id); // Reads the prior event so replacing an episode can update its reverse source-memory links.
    for (const memoryId of previous?.sourceMemoryIds ?? []) this.unlinkMemory(record.id, memoryId); // Removes old reverse edges before installing the replacement record.
    this.records.set(record.id, copyEpisode(record)); // Stores a detached copy so later caller mutations cannot alter the event ledger.
    for (const memoryId of record.sourceMemoryIds) this.linkMemory(record.id, memoryId); // Rebuilds reverse edges from the new authoritative event record.
    return copyEpisode(record); // Returns a detached copy of the newly recorded occurrence.
  } // Ends record.

  get(id: string): EpisodicMemoryRecord | undefined { // Retrieves one exact event by stable event ID.
    const record = this.records.get(id); // Looks up the unique occurrence rather than its associated place.
    return record ? copyEpisode(record) : undefined; // Returns a detached event or undefined when it does not exist.
  } // Ends get.

  list(options: { placeId?: string; countryId?: string; participantId?: string; status?: EpisodeStatus[] } = {}): EpisodicMemoryRecord[] { // Lists events using structured identity and state filters.
    return [...this.records.values()].filter(record => !options.placeId || record.placeId === options.placeId).filter(record => !options.countryId || record.countryId === options.countryId).filter(record => !options.participantId || record.participants.includes(options.participantId)).filter(record => !options.status?.length || options.status.includes(record.status)).sort((a, b) => (a.startTime ?? a.storyTime ?? a.createdAt) - (b.startTime ?? b.storyTime ?? b.createdAt) || a.id.localeCompare(b.id)).map(copyEpisode); // Returns every matching occurrence in stable story-time order without de-duplicating by location.
  } // Ends list.

  findVisits(placeId: string): EpisodicMemoryRecord[] { // Returns all visit events at one exact canonical place.
    return this.list({ placeId }).filter(record => record.kind === 'visit'); // Keeps honeymoon, birthday, and any later visits as separate event records.
  } // Ends findVisits.

  attachMemory(episodeId: string, memoryIds: string[]): EpisodicMemoryRecord { // Links source-backed memory segments to one event without moving or rewriting those memory records.
    const existing = this.records.get(episodeId); // Looks up the exact event that should own the source-memory references.
    if (!existing) throw new Error(`Cannot attach memory to unknown episode: ${episodeId}`); // Refuses to create a dangling event-memory relationship.
    const updated = { ...existing, sourceMemoryIds: uniqueEpisodeStrings([...existing.sourceMemoryIds, ...memoryIds]) }; // Adds new memory references while preserving all earlier links.
    for (const memoryId of updated.sourceMemoryIds) if (!existing.sourceMemoryIds.includes(memoryId)) this.linkMemory(episodeId, memoryId); // Adds only newly created edges to the reverse lookup.
    this.records.set(episodeId, updated); // Saves the updated event links under the same stable event ID.
    return copyEpisode(updated); // Returns the updated event without exposing internal arrays.
  } // Ends attachMemory.

  detachMemories(memoryIds: string[]): string[] { // Removes links to source-memory records that were replaced or deleted during source synchronization.
    const removed = new Set(memoryIds); // Deduplicates removed source IDs and provides constant-time membership checks during link filtering.
    const affectedEpisodeIds = new Set<string>(); // Collects only episodes reachable from the source-memory IDs being removed.
    for (const memoryId of removed) for (const episodeId of this.episodeIdsByMemory.get(memoryId) ?? []) affectedEpisodeIds.add(episodeId); // Uses reverse edges instead of scanning every stored episode.
    const changed: string[] = []; // Collects only event IDs whose source-memory references changed.
    for (const id of affectedEpisodeIds) { // Visits only episodes that reference at least one removed memory ID.
      const record = this.records.get(id); // Resolves the exact affected event before changing its links.
      if (!record) continue; // Skips stale reverse entries defensively.
      const sourceMemoryIds = record.sourceMemoryIds.filter(memoryId => !removed.has(memoryId)); // Removes only the references to the supplied stale memory IDs.
      if (sourceMemoryIds.length === record.sourceMemoryIds.length) continue; // Skips events whose source references were unaffected.
      for (const memoryId of record.sourceMemoryIds) this.unlinkMemory(id, memoryId); // Removes the old reverse edges before replacing the event's link list.
      for (const memoryId of sourceMemoryIds) this.linkMemory(id, memoryId); // Restores reverse edges for source memories that remain attached.
      this.records.set(id, { ...record, sourceMemoryIds }); // Preserves the event itself while replacing only its source-memory link list.
      changed.push(id); // Reports the event whose links were updated.
    } // Ends targeted event-link cleanup.
    return changed; // Returns affected event IDs for synchronization diagnostics.
  } // Ends detachMemories.

  search(options: EpisodeSearchOptions = {}): EpisodeSearchHit[] { // Retrieves events by place, country, participants, status, and explicit text overlap.
    const strict = options.strictKnowledge ?? Boolean(options.perspectiveCharacterIds?.length); // Defaults to strict access filtering whenever NPC perspectives are supplied.
    const perspectives = uniqueEpisodeStrings(options.perspectiveCharacterIds); // Deduplicates every NPC that must share the retrieved event context.
    const allowedStatuses = options.status ? new Set(options.status) : undefined; // Builds the optional event-state filter once before scanning records.
    const queryContext = createEpisodeQueryContext(options.query ?? ''); // Normalizes and tokenizes the search query once for the entire event scan.
    const hits: EpisodeSearchHit[] = []; // Collects only events that pass lifecycle and knowledge checks.
    for (const record of this.records.values()) { // Examines each event separately, even when several records point to the same place.
      if (record.reviewStatus === 'rejected' || record.reviewStatus === 'archived') continue; // Never returns rejected or archived events to ordinary retrieval.
      if (record.reviewStatus === 'candidate' && !options.includeCandidates) continue; // Hides unreviewed dialogue-derived events unless a review tool explicitly requests them.
      if (record.reviewStatus === 'disputed' && !options.includeDisputed) continue; // Hides disputed events from ordinary prompts unless an audit view requests them.
      if (allowedStatuses && !allowedStatuses.has(record.status)) continue; // Keeps planned and completed trips distinguishable when the host supplies a status filter.
      if (options.placeId && record.placeId !== options.placeId) continue; // Uses one exact canonical place ID rather than approximate place-name similarity.
      if (options.placeIds?.length && !options.placeIds.includes(record.placeId ?? '')) continue; // Applies an exact location/descendant allowlist before event relevance ranking.
      if (options.countryId && record.countryId !== options.countryId) continue; // Applies the single-country lock before event relevance ranking.
      if (options.countryIds?.length && !options.countryIds.includes(record.countryId ?? '')) continue; // Applies a multi-country allowlist only when the query explicitly names several countries.
      if (options.participantIds?.some(id => !record.participants.includes(id))) continue; // Requires all requested participants to be explicitly attached to the event.
      if (strict && !explicitlyKnownByAll(record, perspectives)) continue; // Blocks a relevant but unauthorized memory before any relevance score is calculated.
      const temporalMatch = options.storyTimeRanges?.length ? options.storyTimeRanges.some(range => { // Checks exact fictional-day windows before event relevance scoring.
        const eventStart = record.startTime ?? record.storyTime; // Uses the event's authoritative story timestamp rather than its database creation time.
        if (eventStart !== undefined) { // Prefers exact numeric fictional timestamps whenever the host supplied them.
          const eventEnd = record.endTime ?? eventStart + 1; // Treats a point event as a one-millisecond interval while preserving longer visits.
          return eventStart < range.endExclusive && eventEnd > range.startInclusive; // Uses interval overlap so overnight events can match either applicable story date.
        }
        if (record.timeLabel && options.storyTimeAnchor) { // Supports older/manual event records that preserved a calendar label but did not store a numeric timestamp.
          const labelResolution = resolveStoryTimeText(record.timeLabel, options.storyTimeAnchor); // Interprets the original label against the active scene's year, month, and timezone.
          return labelResolution.references.some(reference => reference.range.date === range.date); // Matches only an exact resolved calendar date and never guesses from database creation time.
        }
        return false; // Fails closed when neither a fictional timestamp nor a resolvable source date label exists.
      }) : false; // Records whether this episode belongs to one of the resolved dates.
      if (options.storyTimeRanges?.length && !temporalMatch) continue; // Excludes events from other dates when a temporal reference was resolved.
      const scored = scoreEpisode(record, queryContext); // Scores this occurrence using query evidence prepared once before the candidate scan.
      if (temporalMatch) { scored.score = Math.min(1, scored.score + 0.45); scored.matchedFields.push('temporal'); } // Gives exact date overlap an explainable boost so a relative-time-only query can retrieve the event.
      if (options.query?.trim() && scored.score <= 0 && !options.placeId && !options.placeIds?.length && !options.countryId && !options.countryIds?.length && !options.participantIds?.length && !options.storyTimeRanges?.length) continue; // Avoids unrelated free-text results but permits exact time windows and explicit metadata filters.
      hits.push({ episode: record, score: scored.score, matchedFields: scored.matchedFields }); // Retains an internal read-only record reference until ranking and result truncation are complete.
    } // Ends event candidate scan.
    const intentFields = new Set(['purpose', 'occasion', 'timeLabel', 'temporal']); // Identifies event-specific fields, including exact date evidence, that distinguish repeated visits.
    const intentMatchedHits = hits.filter(hit => hit.matchedFields.some(field => intentFields.has(field))); // Finds episodes whose occasion or story period directly matches the query.
    const selectedHits = intentMatchedHits.length ? intentMatchedHits : hits; // When the user names a specific occasion, suppresses other visits that match only the shared location.
    return selectedHits.sort((a, b) => b.score - a.score || (a.episode.startTime ?? a.episode.storyTime ?? a.episode.createdAt) - (b.episode.startTime ?? b.episode.storyTime ?? b.episode.createdAt) || a.episode.id.localeCompare(b.episode.id)).slice(0, Math.max(0, options.limit ?? 10)).map(hit => ({ ...hit, episode: copyEpisode(hit.episode) })); // Sorts and truncates first, then returns detached copies only for the bounded result set.
  } // Ends search.

  toJSON(): EpisodicMemorySnapshot { // Serializes the event ledger for persistence with the campaign save.
    return { version: 1, records: [...this.records.values()].map(copyEpisode) }; // Returns detached JSON-compatible event records without including derived search caches.
  } // Ends toJSON.

  static fromJSON(snapshot: EpisodicMemorySnapshot): EpisodicMemoryStore { // Restores the event ledger through the same validation and copy path used for new records.
    if (snapshot.version !== 1) throw new Error(`Unsupported episodic memory snapshot version: ${String(snapshot.version)}`); // Rejects unknown schemas rather than silently dropping event identity fields.
    const store = new EpisodicMemoryStore(); // Creates an empty event store before restoring any saved occurrences.
    for (const record of snapshot.records) store.record(record); // Restores each event independently and preserves same-place visit multiplicity.
    return store; // Returns the restored episodic memory store.
  } // Ends fromJSON.
} // Ends EpisodicMemoryStore.
