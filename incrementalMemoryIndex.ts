/** v3.7 Incremental Memory Index: applies only changed records to the existing lightweight search engine. */ // Explains that the index is a derived structure and can always be rebuilt from the source-backed memory ledger.

import { LorebookSearch } from './lorebookSearch'; // Reuses the project's existing local search engine instead of introducing a second heavyweight retrieval dependency.
import type { SearchHit, SearchOptions, Snapshot as LorebookSearchSnapshot } from './lorebookSearch'; // Imports the existing hit, search-option, and binary-snapshot contracts.
import type { RoleplayKnowledgeGraph } from './knowledgeGraph'; // Allows the existing knowledge graph to remain the authoritative strict-access gate.
import { memoryRecordToChunk, scoreMemoryImportance, hashText } from './memoryIntelligence'; // Reuses deterministic memory conversion, importance scoring, and change fingerprints.
import type { MemoryRecord } from './memoryIntelligence'; // Imports the source-backed memory record shape.

export interface MemoryIndexEntry { // Defines the small manifest row used to detect whether one indexed memory changed.
  id: string; // Identifies the stable memory record ID.
  sourceId: string; // Identifies the original source section or chat message.
  fingerprint: string; // Stores a non-cryptographic fingerprint of index-relevant content and metadata.
} // Ends MemoryIndexEntry.

export interface MemoryIndexManifest { // Defines the JSON-compatible manifest saved beside the derived search index.
  version: 1; // Identifies this manifest schema for safe future migrations.
  revision: number; // Counts successful index-changing batches.
  entries: MemoryIndexEntry[]; // Stores one fingerprint row per indexed memory.
} // Ends MemoryIndexManifest.

export interface MemoryIndexSnapshot { // Defines the persistence payload for both the index manifest and its binary search snapshot.
  manifest: MemoryIndexManifest; // Stores the index-to-source fingerprint manifest.
  searchIndex: LorebookSearchSnapshot; // Stores the existing search engine's compact metadata and posting-list binary.
} // Ends MemoryIndexSnapshot.

export interface MemoryIndexSyncResult { // Reports exactly how an incremental update changed the index.
  added: string[]; // Lists memory IDs newly inserted into the index.
  updated: string[]; // Lists memory IDs whose indexed content or metadata changed.
  unchanged: string[]; // Lists memory IDs whose fingerprint matched the existing index entry.
  removed: string[]; // Lists memory IDs removed because their source no longer contains them.
  revision: number; // Returns the manifest revision after this synchronization batch.
} // Ends MemoryIndexSyncResult.

export interface MemorySearchOptions extends SearchOptions { // Extends the existing search options with memory-specific visibility and lifecycle controls.
  perspectiveCharacterIds?: string[]; // Supplies every NPC that must be allowed to know a memory for a shared multi-NPC prompt.
  knowledgeGraph?: RoleplayKnowledgeGraph; // Supplies the existing graph so witness, told, public, and fact-level grants remain authoritative.
  strictKnowledge?: boolean; // Turns on fail-closed per-character knowledge filtering before lexical ranking and PRF.
  knowledgeAsOf?: number; // Supplies the fictional timestamp used to exclude knowledge grants that occur later in the story.
  includeCandidates?: boolean; // Explicitly allows unreviewed candidates to appear with their review status preserved.
  includeDisputed?: boolean; // Explicitly allows disputed records for review/debugging, not ordinary canon prompting.
  includeArchived?: boolean; // Explicitly allows archived records for audit tools, not normal roleplay context.
  importanceWeight?: number; // Sets how much deterministic memory importance contributes to final ranking, from zero to one.
  wallClockNow?: number; // Supplies a Unix timestamp in milliseconds for importance freshness; SearchOptions.now remains story-time days for lexical retrieval.
  activeEntityIds?: string[]; // Supplies the currently relevant canonical IDs for a small contextual importance lift.
} // Ends MemorySearchOptions.

export interface MemorySearchHit extends SearchHit { // Adds the source record and explainable importance score to an existing lexical search hit.
  memory: MemoryRecord; // Returns the full detached memory record so the host can format or inspect it.
  importanceScore: number; // Returns the deterministic importance component used by the second-stage memory ordering.
  finalScore: number; // Returns the normalized lexical-plus-importance score used for final ordering.
} // Ends MemorySearchHit.

const clamp01 = (value: number): number => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)); // Restricts user-provided weights and normalized scores to the zero-to-one interval.
const cloneRecord = (record: MemoryRecord): MemoryRecord => ({ ...record, lorebookStructure: record.lorebookStructure ? { ...record.lorebookStructure, participants: [...record.lorebookStructure.participants], fields: record.lorebookStructure.fields.map(field => ({ ...field })), searchTags: [...record.lorebookStructure.searchTags], extraction: { ...record.lorebookStructure.extraction } } : undefined, addresseeIds: [...record.addresseeIds], entityIds: [...record.entityIds], tags: [...record.tags], access: { ...record.access, knownBy: [...(record.access.knownBy ?? [])], witnessedBy: [...(record.access.witnessedBy ?? [])], toldTo: [...(record.access.toldTo ?? [])], factIds: [...(record.access.factIds ?? [])] }, sourceRefs: [...record.sourceRefs] }); // Returns a detached record including every nested mutable list.

function recordFingerprint(record: MemoryRecord): string { // Calculates whether a record's indexed content and permission metadata have changed.
  const chunk = memoryRecordToChunk(record); // Builds the exact derived chunk shape that will enter the search index.
  const relevant = { id: chunk.id, title: chunk.title ?? '', text: chunk.text, keys: chunk.keys ?? [], order: chunk.order ?? 0, kind: chunk.kind ?? '', source: chunk.source ?? '', knowledge: chunk.knowledge ?? {}, reviewStatus: record.reviewStatus, confidence: record.confidence, importanceOverride: record.importanceOverride, episodeId: record.episodeId ?? '', entityIds: [...record.entityIds].sort(), tags: [...record.tags].sort() }; // Includes every field that can affect retrieval, ranking, or access filtering.
  return hashText(JSON.stringify(relevant)); // Returns a compact equality fingerprint without claiming cryptographic integrity.
} // Ends recordFingerprint.

function isExplicitlyKnown(record: MemoryRecord, perspectiveIds: string[]): boolean { // Implements the no-graph fallback for explicit per-character grants.
  if (perspectiveIds.length === 0) return false; // Fails closed when no active NPC perspective has been supplied.
  if (record.access.visibility === 'public') return true; // Allows only memories explicitly marked public by trusted source metadata.
  if (record.access.visibility === 'narrator-only') return false; // Prevents narrator-only material from entering character dialogue context.
  return perspectiveIds.every(id => record.access.knownBy?.includes(id) || record.access.witnessedBy?.includes(id) || record.access.toldTo?.includes(id)); // Requires every speaker in a shared prompt to have an explicit grant or witness/told record.
} // Ends isExplicitlyKnown.

export class IncrementalMemoryIndex { // Maintains a local searchable index and updates only memory records whose fingerprints changed.
  readonly searchEngine: LorebookSearch; // Exposes the existing search engine for snapshots, entity registration, and advanced host integrations.
  private records = new Map<string, MemoryRecord>(); // Retains detached source-backed memory records by stable ID.
  private entries = new Map<string, MemoryIndexEntry>(); // Tracks source IDs and fingerprints independently from the search engine's postings.
  private recordIdsBySource = new Map<string, Set<string>>(); // Maintains a reverse source-to-record lookup so source replacement/removal does not scan the complete ledger.
  private revision = 0; // Tracks successful index-changing batches for persistence and diagnostics.

  constructor(searchEngine = new LorebookSearch()) { // Accepts an existing search engine or creates a self-contained local memory index.
    this.searchEngine = searchEngine; // Stores the supplied engine so the memory index can reuse its compact postings and bilingual analysis.
  } // Ends constructor.

  get size(): number { // Reports the number of indexed memory records.
    return this.records.size; // Uses the source-backed manifest rather than internal posting-list counts.
  } // Ends size.

  get currentRevision(): number { // Reports the latest successful incremental-index revision.
    return this.revision; // Returns the monotonic local revision counter.
  } // Ends currentRevision.

  private unlinkSourceRecord(id: string, sourceId: string): void { // Removes one record ID from its prior source bucket and deletes empty buckets.
    const ids = this.recordIdsBySource.get(sourceId); // Reads only the bucket that owns this record.
    if (!ids) return; // Keeps repeated cleanup idempotent when a record was already detached.
    ids.delete(id); // Removes the stable memory ID from the source reverse index.
    if (ids.size === 0) this.recordIdsBySource.delete(sourceId); // Avoids retaining empty source buckets.
  } // Ends unlinkSourceRecord.

  private linkSourceRecord(id: string, sourceId: string): void { // Adds one record ID to its current source bucket.
    let ids = this.recordIdsBySource.get(sourceId); // Looks up the exact source bucket.
    if (!ids) { ids = new Set<string>(); this.recordIdsBySource.set(sourceId, ids); } // Creates a bucket only when this source first gains an indexed record.
    ids.add(id); // Stores the stable record ID exactly once.
  } // Ends linkSourceRecord.

  getRecord(id: string): MemoryRecord | undefined { // Retrieves one indexed memory by stable ID.
    const record = this.records.get(id); // Looks up the source-backed record in the manifest.
    return record ? cloneRecord(record) : undefined; // Returns a detached copy so callers cannot mutate index metadata accidentally.
  } // Ends getRecord.

  listRecords(sourceId?: string): MemoryRecord[] { // Lists records for debugging, audits, persistence, or source-specific synchronization.
    return [...this.records.values()].filter(record => !sourceId || record.sourceId === sourceId).sort((a, b) => a.id.localeCompare(b.id)).map(cloneRecord); // Filters deterministically and returns deep-enough copies.
  } // Ends listRecords.

  listRecordsBySourcePrefix(sourcePrefix: string): MemoryRecord[] { // Lists records owned by any exact source ID beginning with one namespace prefix without scanning unrelated memory records.
    if (!sourcePrefix) return []; // Fails closed for an empty prefix so callers cannot accidentally enumerate the complete index.
    const ids = new Set<string>(); // Deduplicates record IDs defensively if a future source index representation permits overlapping buckets.
    for (const [sourceId, sourceRecordIds] of this.recordIdsBySource) { // Visits source buckets rather than every memory record.
      if (!sourceId.startsWith(sourcePrefix)) continue; // Preserves exact namespace-prefix boundaries and excludes similarly named namespaces.
      for (const id of sourceRecordIds) ids.add(id); // Collects only records owned by matching source buckets.
    }
    return [...ids].map(id => this.records.get(id)).filter((record): record is MemoryRecord => Boolean(record)).sort((a, b) => a.id.localeCompare(b.id)).map(cloneRecord); // Returns deterministic detached records for the selected namespace only.
  } // Ends listRecordsBySourcePrefix.

  upsert(record: MemoryRecord): MemoryIndexSyncResult { // Inserts or updates one memory without rebuilding unrelated postings.
    return this.sync([record], { removeMissing: false }); // Delegates validation, fingerprint comparison, and index mutation to the batch implementation.
  } // Ends upsert.

  sync(records: MemoryRecord[], options: { removeMissing?: boolean } = {}): MemoryIndexSyncResult { // Synchronizes a full memory collection and optionally removes records missing from that collection.
    const seen = new Set<string>(); // Detects duplicate IDs before any index mutation begins.
    for (const record of records) { // Validates the entire incoming batch before applying the first change.
      if (!record.id.trim() || !record.sourceId.trim()) throw new Error('Every indexed memory requires stable record and source IDs.'); // Rejects records that cannot be traced or removed safely.
      if (seen.has(record.id)) throw new Error(`Duplicate memory ID in index batch: ${record.id}`); // Prevents two records in one batch from overwriting each other nondeterministically.
      if (!record.text.trim()) throw new Error(`Memory ${record.id} has no searchable text.`); // Prevents empty records from consuming index metadata and skewing counts.
      seen.add(record.id); // Marks the validated memory ID as present in this batch.
    } // Ends preflight validation.
    const added: string[] = []; // Collects newly indexed IDs for the caller's diagnostics.
    const updated: string[] = []; // Collects IDs whose content or retrieval metadata changed.
    const unchanged: string[] = []; // Collects IDs whose fingerprints matched and required no work.
    const removed: string[] = []; // Collects removed IDs when full synchronization is requested.
    let changed = false; // Tracks whether this batch actually mutates indexed state.
    for (const record of records) { // Applies each validated upsert in input order.
      const fingerprint = recordFingerprint(record); // Computes the new retrieval fingerprint before touching the old record.
      const previous = this.entries.get(record.id); // Reads the existing source/index manifest row, if any.
      if (previous?.fingerprint === fingerprint) { // Avoids rebuilding postings when indexed content is unchanged while still maintaining source ownership.
        if (previous.sourceId !== record.sourceId) { this.unlinkSourceRecord(record.id, previous.sourceId); this.linkSourceRecord(record.id, record.sourceId); this.entries.set(record.id, { ...previous, sourceId: record.sourceId }); updated.push(record.id); changed = true; } // Moves the reverse-index edge and source manifest even when searchable text is identical.
        else unchanged.push(record.id); // Reports a true no-op only when both indexed content and source ownership are unchanged.
        this.records.set(record.id, cloneRecord(record)); // Refreshes the detached source-backed record copy.
        continue; // Skips unnecessary lexical posting work.
      }
      if (previous) { this.searchEngine.remove(record.id); this.unlinkSourceRecord(record.id, previous.sourceId); updated.push(record.id); } else added.push(record.id); // Removes old postings and prior source ownership before replacement or records the new insertion.
      this.searchEngine.add(memoryRecordToChunk(record)); // Updates only this memory's search postings and document metadata.
      this.records.set(record.id, cloneRecord(record)); // Stores a detached copy of the latest source-backed record.
      this.entries.set(record.id, { id: record.id, sourceId: record.sourceId, fingerprint }); // Updates the source revision manifest for this memory.
      this.linkSourceRecord(record.id, record.sourceId); // Updates the source revision manifest for this memory.
      changed = true; // Marks the batch as changed so the manifest revision increments once after all operations.
    } // Ends incremental upsert loop.
    if (options.removeMissing) { // Runs source-removal detection only when the caller declares the input to be a complete collection.
      const incomingIds = new Set(records.map(record => record.id)); // Builds a set of the IDs present in the authoritative incoming collection.
      for (const id of [...this.records.keys()]) { // Iterates a stable copy because entries are removed during this loop.
        if (incomingIds.has(id)) continue; // Retains records that are still present in the incoming collection.
        this.searchEngine.remove(id); // Removes the deleted memory from searchable postings.
        this.records.delete(id); // Removes the corresponding source-backed record copy.
        const previous = this.entries.get(id); // Reads the prior source owner before removing its manifest row.
        if (previous) this.unlinkSourceRecord(id, previous.sourceId); // Keeps the reverse source lookup consistent with full-snapshot deletion.
        this.entries.delete(id); // Removes the source fingerprint manifest row.
        removed.push(id); // Reports the removed ID to the host application.
        changed = true; // Marks the batch as changed for revision accounting.
      } // Ends missing-record removal loop.
    } // Ends optional full-snapshot deletion handling.
    if (changed) this.revision++; // Increments the index revision once per successful changed batch, not once per document.
    return { added, updated, unchanged, removed, revision: this.revision }; // Returns a complete deterministic update report.
  } // Ends sync.

  syncSource(sourceId: string, records: MemoryRecord[]): MemoryIndexSyncResult { // Replaces one complete source section without touching memories from other sources.
    if (!sourceId.trim()) throw new Error('Source synchronization requires a non-empty source ID.'); // Requires a stable source identity for safe scoped deletion.
    if (records.some(record => record.sourceId !== sourceId)) throw new Error('Every record in syncSource must belong to the requested source ID.'); // Prevents an accidental cross-source delete or overwrite.
    const incoming = new Set(records.map(record => record.id)); // Builds the complete set of IDs expected for this source after synchronization.
    const removedIds = [...(this.recordIdsBySource.get(sourceId) ?? [])].filter(id => !incoming.has(id)); // Checks only IDs in the requested source bucket instead of scanning every indexed memory.
    const result = this.sync(records, { removeMissing: false }); // Upserts the changed records while preserving all unrelated sources.
    for (const id of removedIds) { this.searchEngine.remove(id); this.records.delete(id); this.entries.delete(id); this.unlinkSourceRecord(id, sourceId); result.removed.push(id); } // Removes only the missing IDs owned by the specified source and updates the reverse lookup.
    if (removedIds.length > 0 && result.added.length + result.updated.length === 0) this.revision++; // Counts a removal-only source update as one new manifest revision.
    result.revision = this.revision; // Returns the final revision after source-scoped deletion.
    return result; // Returns the upsert and removal diagnostics to the importer.
  } // Ends syncSource.

  remove(id: string): boolean { // Removes one memory from both source manifest and search postings.
    if (!this.records.has(id)) return false; // Returns false without changing revision when the memory is unknown.
    this.searchEngine.remove(id); // Removes the document from the existing search engine's postings.
    this.records.delete(id); // Removes the retained source-backed record.
    const previous = this.entries.get(id); // Reads source ownership before removing the manifest entry.
    if (previous) this.unlinkSourceRecord(id, previous.sourceId); // Removes the record from its exact source bucket.
    this.entries.delete(id); // Removes the corresponding fingerprint entry.
    this.revision++; // Records the successful removal as one index revision.
    return true; // Confirms that the indexed memory was removed.
  } // Ends remove.

  removeMany(ids: string[]): string[] { // Removes a group of memories with one revision update for efficient source-level refreshes.
    const removed: string[] = []; // Collects only IDs that actually existed in the current manifest.
    for (const id of new Set(ids)) { // Deduplicates incoming IDs so repeated removal requests do not inflate diagnostics.
      if (!this.records.has(id)) continue; // Skips unknown IDs without changing the search engine or revision.
      this.searchEngine.remove(id); // Removes the memory from lexical and time/place postings.
      this.records.delete(id); // Removes the source-backed memory record from the wrapper.
      const previous = this.entries.get(id); // Reads source ownership before removing the manifest row.
      if (previous) this.unlinkSourceRecord(id, previous.sourceId); // Keeps source reverse lookup consistent during batch deletion.
      this.entries.delete(id); // Removes the matching fingerprint row from the manifest.
      removed.push(id); // Reports the successfully removed record ID.
    } // Ends the batched removal loop.
    if (removed.length > 0) this.revision++; // Advances the manifest once for the complete removal batch.
    return removed; // Returns the exact IDs removed by this operation.
  } // Ends removeMany.

  getEligibleRecordIds(options: MemorySearchOptions = {}): Set<string> { // Exposes the exact lifecycle and character-knowledge allowlist so other retrievers cannot bypass the lexical index's hard privacy rules.
    const strict = options.strictKnowledge ?? Boolean(options.perspectiveCharacterIds?.length); // Uses the same strict-mode default as the ordinary memory search path.
    const perspectiveIds = [...new Set(options.perspectiveCharacterIds ?? [])]; // Deduplicates all active NPC perspectives before a shared prompt is authorized.
    const includeCandidates = options.includeCandidates ?? false; // Keeps unreviewed dialogue out unless the caller explicitly requests a review view.
    const includeDisputed = options.includeDisputed ?? false; // Keeps disputed facts out of ordinary semantic retrieval by default.
    const includeArchived = options.includeArchived ?? false; // Keeps archived audit material out of ordinary semantic retrieval by default.
    const eligible = new Set<string>(); // Collects only memory IDs that pass every hard permission and lifecycle condition.
    for (const record of this.records.values()) { // Checks every source-backed record before any semantic score can be calculated.
      if (record.reviewStatus === 'rejected') continue; // Never allows rejected memories into normal semantic retrieval.
      if (record.reviewStatus === 'archived' && !includeArchived) continue; // Excludes archived records unless the host is explicitly running an audit.
      if (record.reviewStatus === 'disputed' && !includeDisputed) continue; // Excludes disputed records from normal NPC context.
      if (record.reviewStatus === 'candidate' && !includeCandidates) continue; // Excludes unreviewed candidates from ordinary roleplay context.
      if (strict) { // Applies the same fail-closed character knowledge gate as the lexical search path.
        if (perspectiveIds.length === 0) continue; // Blocks every private or unknown record when strict mode has no active NPC identity.
        const chunk = memoryRecordToChunk(record); // Converts the record into the exact knowledge metadata representation used by lexical search.
        const allowed = options.knowledgeGraph ? options.knowledgeGraph.canAccessChunkForAll(perspectiveIds, chunk, options.knowledgeAsOf) : isExplicitlyKnown(record, perspectiveIds); // Uses the authoritative knowledge graph or the conservative per-character grant fallback.
        if (!allowed) continue; // Ensures semantic similarity and MaxSim can never grant an NPC knowledge they do not possess.
      } // Ends strict knowledge checks.
      if (options.candidateFilter && !options.candidateFilter(memoryRecordToChunk(record))) continue; // Preserves host-specific candidate restrictions before exposing IDs to another retriever.
      eligible.add(record.id); // Adds this record only after review, knowledge, and host filters all succeed.
    } // Ends source-backed memory eligibility scan.
    return eligible; // Returns a detached allowlist whose membership is the sole authority for semantic candidate access.
  } // Ends getEligibleRecordIds.

  search(query: string, options: MemorySearchOptions = {}): MemorySearchHit[] { // Searches memory records and blends lexical relevance with deterministic importance.
    const strict = options.strictKnowledge ?? Boolean(options.perspectiveCharacterIds?.length); // Defaults to strict filtering whenever an NPC perspective is explicitly supplied.
    const perspectiveIds = [...new Set(options.perspectiveCharacterIds ?? [])]; // Deduplicates the full speaker list for shared-prompt authorization checks.
    const includeCandidates = options.includeCandidates ?? false; // Excludes unreviewed chat candidates unless the caller explicitly requests them.
    const includeDisputed = options.includeDisputed ?? false; // Hides disputed facts from ordinary prompt construction by default.
    const includeArchived = options.includeArchived ?? false; // Hides archived audit records from ordinary prompt construction by default.
    const importanceWeight = clamp01(options.importanceWeight ?? 0.22); // Keeps lexical relevance dominant unless the host explicitly changes the balance.
    const hostFilter = options.candidateFilter; // Preserves any additional application-level permission or business-rule filter.
    const filteredOptions: SearchOptions = { ...options, candidateFilter: chunk => { // Installs the memory lifecycle and privacy filter before first-stage retrieval and pseudo-relevance feedback.
      const record = this.records.get(chunk.id); // Resolves the exact source-backed memory behind the candidate chunk.
      if (!record) return false; // Rejects stale search-index chunks with no current source record.
      if (record.reviewStatus === 'rejected') return false; // Never retrieves explicitly rejected memories into normal context.
      if (record.reviewStatus === 'archived' && !includeArchived) return false; // Hides archived memories unless an audit caller requests them.
      if (record.reviewStatus === 'disputed' && !includeDisputed) return false; // Hides disputed memories unless a reviewer requests an explicit audit view.
      if (record.reviewStatus === 'candidate' && !includeCandidates) return false; // Prevents unreviewed dialogue or generated text from appearing as accepted memory by default.
      if (strict) { // Applies fail-closed NPC privacy checks before lexical ranking can use the candidate.
        if (perspectiveIds.length === 0) return false; // Blocks all records when strict mode has no speaker identity.
        const allowed = options.knowledgeGraph ? options.knowledgeGraph.canAccessChunkForAll(perspectiveIds, chunk) : isExplicitlyKnown(record, perspectiveIds); // Uses the canonical graph when supplied or requires explicit per-character grants as a safe fallback.
        if (!allowed) return false; // Ensures relevance or importance can never override character knowledge permissions.
      } // Ends strict knowledge filtering.
      return hostFilter ? hostFilter(chunk) : true; // Applies the host application's additional candidate filter after memory-specific safeguards.
    } }; // Completes the filtered search options passed into the existing retrieval engine.
    const hits = this.searchEngine.search(query, filteredOptions); // Runs the existing bilingual lexical, time/place, session, and ranking features on allowed candidates only.
    if (!hits.length) return []; // Returns an empty result when no memory passes the filters or matches the query.
    const minLexical = Math.min(...hits.map(hit => hit.score)); // Finds the weakest returned lexical score for safe local normalization.
    const maxLexical = Math.max(...hits.map(hit => hit.score)); // Finds the strongest returned lexical score for safe local normalization.
    const lexicalSpan = maxLexical - minLexical; // Stores the score range used for min-max normalization.
    return hits.map(hit => { // Adds importance and a detached source record to each permitted result.
      const memory = this.records.get(hit.id); // Retrieves the source record corresponding to the indexed chunk.
      if (!memory) return undefined; // Defensively ignores a record removed between retrieval and result assembly.
      const lexicalScore = lexicalSpan > 0 ? (hit.score - minLexical) / lexicalSpan : 1; // Normalizes lexical relevance across this result set without altering the underlying search score.
      const importanceScore = scoreMemoryImportance(memory, { now: options.wallClockNow, activeEntityIds: options.activeEntityIds }); // Computes the auditable memory importance signal from source metadata and current entity context.
      const finalScore = (1 - importanceWeight) * lexicalScore + importanceWeight * importanceScore; // Blends lexical match with durable memory importance using a configurable bounded weight.
      return { ...hit, memory: cloneRecord(memory), importanceScore, finalScore }; // Returns the extended hit without losing the original engine features or score.
    }).filter((hit): hit is MemorySearchHit => Boolean(hit)).sort((a, b) => b.finalScore - a.finalScore || b.score - a.score || a.id.localeCompare(b.id)); // Sorts deterministically by final score, original retrieval score, and stable ID.
  } // Ends search.

  compact(): void { // Freezes the underlying postings into compact typed arrays after bulk ingestion.
    this.searchEngine.compact(); // Delegates memory compaction to the existing tested search engine.
  } // Ends compact.

  toManifest(): MemoryIndexManifest { // Exports the lightweight source-to-index fingerprint manifest.
    return { version: 1, revision: this.revision, entries: [...this.entries.values()].sort((a, b) => a.id.localeCompare(b.id)).map(entry => ({ ...entry })) }; // Returns stable JSON-compatible metadata without duplicating memory text.
  } // Ends toManifest.

  snapshot(): MemoryIndexSnapshot { // Captures both the source manifest and optimized search postings for fast application restarts.
    return { manifest: this.toManifest(), searchIndex: this.searchEngine.snapshot() }; // Delegates binary serialization to the existing search engine and stores the matching source manifest.
  } // Ends snapshot.

  static fromRecords(records: MemoryRecord[], manifest: MemoryIndexManifest, config?: ConstructorParameters<typeof LorebookSearch>[0]): IncrementalMemoryIndex { // Rebuilds postings from authoritative records and restores the manifest revision after verification.
    if (manifest.version !== 1) throw new Error(`Unsupported memory-index manifest version: ${String(manifest.version)}`); // Rejects unknown manifest schemas before rebuilding the derived index.
    const engine = new IncrementalMemoryIndex(new LorebookSearch(config)); // Creates a fresh local search engine with the caller's indexing configuration.
    engine.sync(records, { removeMissing: true }); // Rebuilds postings from source records because memory text and provenance are the authoritative data.
    const actual = JSON.stringify(engine.toManifest().entries); // Serializes rebuilt fingerprints in deterministic ID order.
    const expected = JSON.stringify([...manifest.entries].sort((a, b) => a.id.localeCompare(b.id))); // Sorts the stored manifest entries for stable equality comparison.
    if (actual !== expected) throw new Error('Memory records do not match the saved index manifest; reject the stale manifest and rebuild from a trusted source.'); // Prevents a stale manifest from being treated as valid for different source records.
    engine.revision = manifest.revision; // Restores the saved revision only after every source fingerprint has been verified.
    return engine; // Returns a rebuilt and verified index ready for incremental updates.
  } // Ends fromRecords.

  static fromSnapshot(snapshot: MemoryIndexSnapshot, records: MemoryRecord[], config?: ConstructorParameters<typeof LorebookSearch>[0]): IncrementalMemoryIndex { // Restores a saved search index only when its source record manifest can be verified.
    if (snapshot.manifest.version !== 1) throw new Error(`Unsupported memory-index manifest version: ${String(snapshot.manifest.version)}`); // Rejects unknown manifests rather than misinterpreting their fields.
    const indexed = LorebookSearch.fromSnapshot(snapshot.searchIndex, config); // Restores the optimized term/posting structures without retokenizing every record.
    const engine = new IncrementalMemoryIndex(indexed); // Creates the memory-aware wrapper around the restored search engine.
    for (const record of records) { engine.records.set(record.id, cloneRecord(record)); engine.entries.set(record.id, { id: record.id, sourceId: record.sourceId, fingerprint: recordFingerprint(record) }); engine.linkSourceRecord(record.id, record.sourceId); } // Rebuilds the source-backed manifest and reverse source lookup from authoritative persisted memory records.
    const actual = JSON.stringify(engine.toManifest().entries); // Serializes the reconstructed manifest entries in deterministic ID order.
    const expectedEntries = [...snapshot.manifest.entries].sort((a, b) => a.id.localeCompare(b.id)); // Sorts the stored manifest entries for stable comparison.
    if (actual !== JSON.stringify(expectedEntries)) throw new Error('Memory-index snapshot does not match the supplied source records; rebuild the derived index instead of trusting stale postings.'); // Rejects a search snapshot if the authoritative records do not match its fingerprints.
    engine.revision = snapshot.manifest.revision; // Restores the revision only after the index and source manifest have been verified.
    return engine; // Returns a verified index ready for incremental updates and searches.
  } // Ends fromSnapshot.
} // Ends IncrementalMemoryIndex.
