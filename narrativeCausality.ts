/** v3.9 Narrative Recall: connects accepted episodic memories through explicit causal and narrative relationships. */ // Explains that this module builds a small event graph over the existing episodic ledger instead of asking a large model to reconstruct the story.

import type { EpisodicMemoryRecord, EpisodicMemoryStore } from './episodicMemory'; // Reuses canonical event records and their existing character-access metadata.

export type CausalRelation = 'caused' | 'enabled' | 'motivated' | 'triggered' | 'resulted-in' | 'led-to' | 'prevented' | 'followed-by' | 'learned-from' | 'strengthened'; // Names explicit directed relationships between separate narrative episodes.
export type CausalLinkStatus = 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'retracted'; // Keeps proposed causal explanations out of ordinary recall until a trusted reviewer confirms them.
export type NarrativeRecallDirection = 'forward' | 'backward' | 'both'; // Controls whether recall follows consequences, causes, or both directions.

export interface CausalMemoryLink { // Defines one auditable directed relationship between two existing episode IDs.
  id: string; // Supplies a stable unique ID for updating, reviewing, and retracting this relationship.
  fromEpisodeId: string; // Identifies the source event that caused, enabled, motivated, or otherwise precedes the target event.
  toEpisodeId: string; // Identifies the target event affected or connected by the source event.
  relation: CausalRelation; // Describes the exact relationship and prevents simple chronology from being mistaken for causation.
  status: CausalLinkStatus; // Determines whether this edge may participate in normal narrative recall.
  confidence: number; // Records evidence confidence separately from event importance or relevance.
  evidenceSource: string; // Names the curator, user canon, source memory, or application action supporting the link.
  sourceRefs: string[]; // Retains message, lorebook section, or review references that support the relationship.
  confirmedBy?: string; // Records which trusted reviewer explicitly accepted the candidate as a narrative fact.
  reviewedBy?: string; // Records who made the latest accept, dispute, or reject decision for audit purposes.
  recordedAt: number; // Records when the link was first added to the memory database and never changes during review.
  reviewedAt?: number; // Records when a trusted reviewer last changed the link's review state.
  note?: string; // Stores the human-readable explanation without changing either linked episode.
  sourceEventId?: string; // Optionally links the relationship itself to a reversible story event for rollback.
} // Ends CausalMemoryLink.

export interface CausalMemoryInput extends Omit<CausalMemoryLink, 'status' | 'confidence' | 'sourceRefs' | 'recordedAt'> { // Defines the smaller link input accepted when a new causal relationship is proposed.
  status?: CausalLinkStatus; // Allows a trusted host to supply an explicit review state; new links default to candidate.
  confidence?: number; // Allows a curator or evidence extractor to supply confidence while avoiding default certainty.
  sourceRefs?: string[]; // Allows optional source citations to be attached to the new relationship.
  recordedAt?: number; // Allows deterministic imports and tests to preserve the original link-recording time.
} // Ends CausalMemoryInput.

export interface NarrativeRecallOptions { // Defines privacy, traversal, and result-size controls for causal memory recall.
  perspectiveCharacterIds?: string[]; // Lists every NPC that will receive the shared recall context; all must be explicitly allowed to know every episode.
  strictKnowledge?: boolean; // Enables fail-closed knowledge checks and defaults to strict whenever a perspective is supplied.
  direction?: NarrativeRecallDirection; // Selects downstream consequences, upstream causes, or both; defaults to both.
  maxDepth?: number; // Caps graph hops from the requested seed episode so old histories do not flood the prompt.
  maxEpisodes?: number; // Caps the number of distinct event records returned, including the seed.
  includeSeed?: boolean; // Controls whether the starting episode is included in the result; defaults to true.
} // Ends NarrativeRecallOptions.

export interface NarrativeRecallHit { // Returns one event with its graph distance and the accepted causal links that connect it to the seed.
  episode: EpisodicMemoryRecord; // Returns the detached event record from the existing episodic store.
  depth: number; // Reports the number of accepted causal links between the seed and this event.
  path: CausalMemoryLink[]; // Records the actual directed link path so the prompt can preserve why events are connected.
} // Ends NarrativeRecallHit.

export interface NarrativeRecallResult { // Returns the safe event chain and warnings for one requested narrative recall operation.
  seedEpisodeId: string; // Identifies the event from which the recall graph traversal started.
  hits: NarrativeRecallHit[]; // Contains only accepted events whose access rules passed for all requested NPC perspectives.
  links: CausalMemoryLink[]; // Contains only accepted links whose two endpoints are both accessible.
  warnings: string[]; // Explains missing seeds, missing speaker attribution, or inaccessible event chains.
} // Ends NarrativeRecallResult.

export interface NarrativeCausalSnapshot { // Defines the JSON persistence format for causal links independently from the episode records.
  version: 1; // Identifies the current causal-graph schema.
  links: CausalMemoryLink[]; // Persists accepted, candidate, disputed, rejected, and retracted link history.
} // Ends NarrativeCausalSnapshot.

const uniqueCausalStrings = (values: string[]): string[] => [...new Set(values.map(value => value.trim()).filter(Boolean))]; // Removes blank and duplicate identifiers while preserving the curator's ordering.
const copyLink = (link: CausalMemoryLink): CausalMemoryLink => ({ ...link, sourceRefs: [...link.sourceRefs] }); // Returns a detached link so callers cannot mutate the internal graph.
const uniquePathKey = (path: CausalMemoryLink[]): string => path.map(link => link.id).join('>'); // Creates a stable path key to avoid returning the same path more than once.

export class NarrativeCausalMemoryEngine { // Stores a small directed event graph and recalls only evidence-backed narrative chains.
  private links = new Map<string, CausalMemoryLink>(); // Indexes causal links independently from the episodic event identities they connect.

  constructor(private readonly episodes: EpisodicMemoryStore) {} // Receives the campaign's existing episode store so every graph endpoint is validated against a real event.

  addLink(input: CausalMemoryInput): CausalMemoryLink { // Adds a new candidate or curator-confirmed causal relationship between two existing episodes.
    if (!input.id.trim() || !input.evidenceSource.trim()) throw new Error('A causal link requires a stable ID and evidence source.'); // Rejects links that cannot be traced or reviewed.
    if (input.fromEpisodeId === input.toEpisodeId) throw new Error('A causal link cannot connect an episode to itself.'); // Rejects a self-loop that would have no meaningful narrative connection.
    if (!this.episodes.get(input.fromEpisodeId) || !this.episodes.get(input.toEpisodeId)) throw new Error('Both causal-link episode IDs must already exist in the episodic store.'); // Prevents dangling references to nonexistent or mistyped events.
    if (!Number.isFinite(input.confidence ?? 0.65) || (input.confidence ?? 0.65) < 0 || (input.confidence ?? 0.65) > 1) throw new Error('Causal-link confidence must be between zero and one.'); // Validates confidence before changing the graph.
    if ((input.status ?? 'candidate') === 'accepted' && !input.confirmedBy?.trim()) throw new Error('An accepted causal link requires confirmedBy reviewer attribution.'); // Prevents an automatically generated relationship from entering trusted recall without explicit approval.
    const link: CausalMemoryLink = { ...input, status: input.status ?? 'candidate', confidence: input.confidence ?? 0.65, sourceRefs: uniqueCausalStrings(input.sourceRefs ?? []), recordedAt: input.recordedAt ?? Date.now() }; // Applies conservative defaults while preserving the supplied evidence and review state.
    this.links.set(link.id, copyLink(link)); // Saves the detached candidate or accepted link under its stable ID.
    return copyLink(link); // Returns a detached relationship for logging, review, or UI display.
  } // Ends addLink.

  getLink(id: string): CausalMemoryLink | undefined { // Retrieves one graph relationship by its stable ID.
    const link = this.links.get(id); // Looks up the exact causal-link identifier.
    return link ? copyLink(link) : undefined; // Returns a detached edge or undefined when it is not registered.
  } // Ends getLink.

  listLinks(status?: CausalLinkStatus): CausalMemoryLink[] { // Lists relationships for audits, manual review, and campaign export.
    return [...this.links.values()].filter(link => !status || link.status === status).sort((a, b) => a.recordedAt - b.recordedAt || a.id.localeCompare(b.id)).map(copyLink); // Uses stable ordering and never omits historical candidate or rejected links unless a status filter asks for it.
  } // Ends listLinks.

  reviewLink(id: string, decision: 'accepted' | 'disputed' | 'rejected', reviewerId: string, note?: string): CausalMemoryLink { // Lets a trusted host or human curator explicitly decide whether a proposed connection belongs in narrative canon.
    if (!reviewerId.trim()) throw new Error('A causal-link review requires reviewerId.'); // Requires attributable adjudication rather than silent auto-acceptance.
    const current = this.links.get(id); // Retrieves the candidate edge being reviewed.
    if (!current) throw new Error(`Unknown causal link: ${id}`); // Rejects review requests for nonexistent links.
    const updated: CausalMemoryLink = { ...current, status: decision, confirmedBy: decision === 'accepted' ? reviewerId : undefined, reviewedBy: reviewerId, note: note ?? current.note, reviewedAt: Date.now() }; // Changes the review state while preserving the original source endpoints and evidence references.
    this.links.set(id, updated); // Stores the reviewed state for all subsequent recall operations.
    return copyLink(updated); // Returns a detached reviewed link.
  } // Ends reviewLink.

  recallFromEpisode(seedEpisodeId: string, options: NarrativeRecallOptions = {}): NarrativeRecallResult { // Walks the accepted event graph from one episode without inferring unrecorded causes or leaking private memories.
    const warnings: string[] = []; // Collects conditions that prevent complete or safe narrative recall.
    const seed = this.episodes.get(seedEpisodeId); // Resolves the seed through the authoritative event store.
    if (!seed) return { seedEpisodeId, hits: [], links: [], warnings: [`Unknown seed episode: ${seedEpisodeId}`] }; // Fails safely when the requested event does not exist.
    const strict = options.strictKnowledge ?? Boolean(options.perspectiveCharacterIds?.length); // Defaults to strict access whenever any NPC perspective is supplied.
    const perspectives = uniqueCausalStrings(options.perspectiveCharacterIds ?? []); // Deduplicates the NPC IDs that must all be allowed to know the recalled chain.
    if (strict && perspectives.length === 0) return { seedEpisodeId, hits: [], links: [], warnings: ['Strict narrative recall requires at least one explicit perspectiveCharacterId; no events were returned.'] }; // Fails closed rather than retrieving private event chains for an unspecified audience.
    const accessible = this.episodes.search({ query: '', perspectiveCharacterIds: perspectives, strictKnowledge: strict, includeCandidates: false, includeDisputed: false, limit: Number.MAX_SAFE_INTEGER }); // Reuses the episodic store's event-access rules before causal traversal begins.
    const accessibleEpisodes = new Map(accessible.filter(hit => hit.episode.reviewStatus === 'accepted').map(hit => [hit.episode.id, hit.episode])); // Keeps only accepted episodes that every requested character is explicitly allowed to know.
    if (!accessibleEpisodes.has(seedEpisodeId)) return { seedEpisodeId, hits: [], links: [], warnings: ['The seed episode is unknown to at least one requested NPC or is not accepted canon.'] }; // Prevents a causal graph from revealing an inaccessible starting event.
    const acceptedLinks = [...this.links.values()].filter(link => link.status === 'accepted' && accessibleEpisodes.has(link.fromEpisodeId) && accessibleEpisodes.has(link.toEpisodeId)); // Excludes candidates, disputed links, and every edge touching an inaccessible event.
    const direction = options.direction ?? 'both'; // Defaults to retrieving both preceding causes and subsequent consequences.
    const maxDepth = Math.max(0, Math.floor(options.maxDepth ?? 3)); // Caps causal traversal to keep context small and deterministic.
    const maxEpisodes = Math.max(1, Math.floor(options.maxEpisodes ?? 12)); // Ensures the seed can be returned while limiting the maximum number of event nodes.
    const includeSeed = options.includeSeed !== false; // Includes the requested starting event unless the caller explicitly asks for surrounding events only.
    const hits = new Map<string, NarrativeRecallHit>(); // Tracks the shortest accepted path found for each accessible event.
    const queue: { episodeId: string; path: CausalMemoryLink[] }[] = [{ episodeId: seedEpisodeId, path: [] }]; // Starts a breadth-first traversal so nearer narrative connections win over longer chains.
    hits.set(seedEpisodeId, { episode: accessibleEpisodes.get(seedEpisodeId) as EpisodicMemoryRecord, depth: 0, path: [] }); // Inserts the seed with zero causal distance before traversing its neighbors.
    const visitedPaths = new Set<string>(); // Prevents a cycle from repeatedly expanding an identical link path.
    while (queue.length > 0 && hits.size < maxEpisodes) { // Continues breadth-first traversal until the graph is exhausted or the context cap is reached.
      const current = queue.shift() as { episodeId: string; path: CausalMemoryLink[] }; // Removes the oldest queued node so traversal order remains breadth-first.
      if (current.path.length >= maxDepth) continue; // Stops expanding a node once it reaches the configured causal depth.
      const adjacent = acceptedLinks.filter(link => (direction !== 'backward' && link.fromEpisodeId === current.episodeId) || (direction !== 'forward' && link.toEpisodeId === current.episodeId)); // Selects outgoing edges for forward recall and incoming edges for backward recall.
      for (const link of adjacent) { // Processes each accepted edge adjacent to the current event.
        const nextId = link.fromEpisodeId === current.episodeId ? link.toEpisodeId : link.fromEpisodeId; // Determines the neighboring event at the opposite end of the directed edge.
        const nextPath = [...current.path, link]; // Extends the actual causal path so the output can explain why the next event was recalled.
        const pathKey = uniquePathKey(nextPath); // Creates a unique traversal marker from the ordered edge IDs.
        if (visitedPaths.has(pathKey)) continue; // Skips an already-expanded path so cyclic causal graphs cannot loop forever.
        visitedPaths.add(pathKey); // Marks this exact route as visited before expanding it.
        const nextEpisode = accessibleEpisodes.get(nextId); // Retrieves the neighboring event only from the already authorized event map.
        if (!nextEpisode) continue; // Applies a final fail-closed check before an event can enter the recall result.
        const currentHit = hits.get(nextId); // Checks whether another route already found this event at a shorter depth.
        if (!currentHit || nextPath.length < currentHit.depth) hits.set(nextId, { episode: nextEpisode, depth: nextPath.length, path: nextPath.map(copyLink) }); // Keeps the shortest known path for the event instead of duplicating it through several graph routes.
        if (!currentHit) queue.push({ episodeId: nextId, path: nextPath }); // Expands each newly discovered event once to bound cycles and repeated work.
        if (hits.size >= maxEpisodes) break; // Stops adding events immediately when the configured result cap is reached.
      } // Ends adjacent-edge traversal.
    } // Ends breadth-first recall traversal.
    const ordered = [...hits.values()].filter(hit => includeSeed || hit.episode.id !== seedEpisodeId).sort((a, b) => a.depth - b.depth || (a.episode.storyTime ?? a.episode.startTime ?? a.episode.createdAt) - (b.episode.storyTime ?? b.episode.startTime ?? b.episode.createdAt) || a.episode.id.localeCompare(b.episode.id)); // Sorts by causal distance then story chronology without confusing temporal sequence with causation.
    const includedIds = new Set(ordered.map(hit => hit.episode.id)); // Builds the final included-event set for edge rendering.
    const usedLinks = acceptedLinks.filter(link => includedIds.has(link.fromEpisodeId) && includedIds.has(link.toEpisodeId)).map(copyLink); // Returns only accepted causal links whose two endpoint events appear in this authorized result.
    if (ordered.length === 1) warnings.push('No accepted, accessible causal neighbors were found; only the seed event is available.'); // Makes an isolated event visible as an incomplete chain rather than inventing an explanation.
    return { seedEpisodeId, hits: ordered, links: usedLinks, warnings }; // Returns the safe event chain, exact causal edges, and any recall limitations.
  } // Ends recallFromEpisode.

  rollbackEpisode(episodeId: string, reason: string): number { // Retracts causal links touching an episode that the host application has rewound or invalidated.
    if (!this.episodes.get(episodeId)) throw new Error(`Cannot roll back causal links for unknown episode: ${episodeId}`); // Requires a known episode ID so a typo cannot retract unrelated history.
    let retracted = 0; // Counts the number of causal edges affected by the rollback.
    for (const [id, link] of this.links) { // Scans the small causal-edge ledger to locate relationships connected to the rewound event.
      if ((link.fromEpisodeId !== episodeId && link.toEpisodeId !== episodeId) || link.status === 'retracted') continue; // Skips unrelated or already retracted links.
      this.links.set(id, { ...link, status: 'retracted', note: [link.note, `Rollback: ${reason}`].filter(Boolean).join(' | '), reviewedBy: 'system:rollback', reviewedAt: Date.now() }); // Retains the edge for audit while removing it from ordinary narrative recall.
      retracted += 1; // Increments the rollback count for diagnostics.
    } // Ends rollback scan.
    return retracted; // Reports how many links were made inactive.
  } // Ends rollbackEpisode.

  toJSON(): NarrativeCausalSnapshot { // Serializes every accepted, candidate, disputed, rejected, and retracted relationship.
    return { version: 1, links: [...this.links.values()].map(copyLink) }; // Returns a detached JSON snapshot without duplicating episodic event records.
  } // Ends toJSON.

  static fromJSON(snapshot: NarrativeCausalSnapshot, episodes: EpisodicMemoryStore): NarrativeCausalMemoryEngine { // Restores causal links against the already-restored episode store.
    if (snapshot.version !== 1) throw new Error(`Unsupported narrative causal snapshot version: ${String(snapshot.version)}`); // Rejects an unknown schema before dropping causal relationships.
    const engine = new NarrativeCausalMemoryEngine(episodes); // Creates the graph with the campaign event store as its endpoint authority.
    for (const link of snapshot.links) { // Validates and restores each persisted edge through the normal addLink path.
      engine.addLink({ ...link, sourceRefs: [...link.sourceRefs] }); // Rechecks episode existence, confidence, reviewer attribution, and stable IDs during restore.
    } // Ends link restoration.
    return engine; // Returns the restored causal graph only after every edge passes validation.
  } // Ends fromJSON.
} // Ends NarrativeCausalMemoryEngine.

export function renderNarrativeRecall(result: NarrativeRecallResult): string { // Renders an authorized causal event chain with explicit relationship labels for the roleplay prompt.
  if (!result.hits.length) return `NARRATIVE RECALL: No permitted event chain is available for ${result.seedEpisodeId}. ${result.warnings.join(' ')}`; // Refuses to invent story history when no event passed privacy and acceptance checks.
  const lines = result.hits.map(hit => { const relationPath = hit.path.map(link => `${link.fromEpisodeId} -[${link.relation}]-> ${link.toEpisodeId}`).join(' ; '); return `- [depth=${hit.depth}; episode=${hit.episode.id}] ${hit.episode.title}${relationPath ? ` | causal path: ${relationPath}` : ' | seed event'}`; }); // Preserves the event identity and the actual reviewed edges that connect it to the seed.
  return ['NARRATIVE RECALL (explicit accepted relationships only; chronology alone is not causation):', ...lines, 'RULE: Do not invent missing causes, consequences, participants, or memories. Each NPC may recall only the returned events they are explicitly allowed to know.'].join('\n'); // Adds a final instruction preventing the model from turning a sequence into an unsupported causal story.
} // Ends renderNarrativeRecall.
