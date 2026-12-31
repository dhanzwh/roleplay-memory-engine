/** v3.7 Memory Intelligence: deterministic memory records, awareness signals, and lossless consolidation. */ // Explains that this module builds useful memory structure without calling a generative model.

import { parseRoleplayInput } from './roleplayInput'; // Reuses the existing parser so action, dialogue, and narration retain their original boundaries.
import type { RoleplayInputAnalysis, RoleplaySegment, RoleplaySegmentKind } from './roleplayInput'; // Imports parser types without adding runtime dependencies.
import type { Chunk, ChunkKnowledgeMetadata } from './lorebookSearch'; // Uses the existing search-index contract when memories are converted into searchable chunks.
import type { EntityIdentityRegistry, MentionResolution } from './entityResolution'; // Reuses curated identities and explicit aliases without asking a large model to guess names.\nimport type { StructuredLoreEntry } from './lorebookStructure'; // Stores deterministic lorebook structure as first-class source metadata.

export type MemoryKind = 'canon' | 'profile' | 'relationship' | 'event' | 'state' | 'preference' | 'action' | 'dialogue' | 'plan' | 'observation' | 'correction' | 'unknown'; // Separates stable facts, events, mental preferences, plans, and unclassified text.
export type MemorySourceType = 'immutable-lorebook' | 'user-turn' | 'assistant-turn' | 'manual' | 'derived'; // Identifies where a memory originated without changing its source.
export type MemoryReviewStatus = 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'archived'; // Prevents unreviewed statements from silently becoming established canon.
export type MemoryVisibility = 'private' | 'public' | 'narrator-only'; // Reuses the same visibility vocabulary as the knowledge-isolation layer.
export type MemoryEvidenceClass = 'canon' | 'player-action' | 'dialogue' | 'narration' | 'reported' | 'derived' | 'manual'; // Describes the type of evidence rather than claiming that every statement is objectively true.

export interface MemoryAccess { // Defines who may receive a memory when a strict NPC perspective is active.
  visibility?: MemoryVisibility; // Marks an explicitly public, private, or narrator-only memory; missing visibility remains unknown.
  knownBy?: string[]; // Lists character IDs explicitly authorized to know the memory.
  witnessedBy?: string[]; // Lists character IDs explicitly confirmed to have witnessed the event or information.
  toldTo?: string[]; // Lists character IDs explicitly told the information by another speaker.
  factIds?: string[]; // Links the memory to granular knowledge-graph fact IDs when the host application has them.
  eventId?: string; // Links the memory to a specific event for knowledge grants and event rollback.
} // Ends MemoryAccess.

export interface MemoryRecord { // Defines one source-backed memory without rewriting the original source text.
  id: string; // Supplies a stable ID for updates, references, and deduplication.
  sourceId: string; // Identifies the original lorebook section, chat message, document, or manual record.
  sourceRevision?: string; // Records the host application's source revision so incremental indexing can detect changes.
  sourceType: MemorySourceType; // Identifies whether the record came from immutable canon, player input, assistant output, or manual curation.
  sourceText: string; // Preserves the complete original source text exactly as received by this module.
  text: string; // Stores the exact selected segment or source passage that the model may later receive.
  title?: string; // Stores an optional short label supplied by the host application without inventing a summary.
  kind: MemoryKind; // Categorizes the selected content using explicit metadata or conservative local rules.
  evidenceClass: MemoryEvidenceClass; // Labels the evidence origin so dialogue, action, canon, and derived information stay distinct.
  segmentKind?: RoleplaySegmentKind; // Records whether the segment was action, dialogue, or narration in the user's format.
  segmentStart?: number; // Stores the segment's start offset within the unchanged source message.
  segmentEnd?: number; // Stores the segment's end offset within the unchanged source message.
  speakerId?: string; // Stores a speaker only when the host application explicitly identifies one.
  addresseeIds: string[]; // Stores only explicitly resolved addressees; a name mention is not automatically a listener.
  entityIds: string[]; // Stores entity IDs explicitly resolved by the host or a trusted extractor.
  tags: string[]; // Stores curated search/filter tags without changing source wording.\n  lorebookStructure?: StructuredLoreEntry; // Stores typed, source-derived lorebook metadata independently from the original prose.
  access: MemoryAccess; // Stores per-character access metadata; missing grants remain unknown in strict mode.
  reviewStatus: MemoryReviewStatus; // Records whether the content is accepted, still a candidate, disputed, rejected, or archived.
  confidence: number; // Records confidence in the source/evidence separately from importance.
  importanceOverride?: number; // Allows a trusted curator to set an explicit normalized importance score.
  createdAt: number; // Records when the memory entered this engine.
  storyTime?: number; // Records the fictional-world time when the event or fact applies, when known.
  validFrom?: number; // Records the start of a fact's fictional-world validity interval, when known.
  validTo?: number; // Records the end of a fact's fictional-world validity interval, when known.
  sceneId?: string; // Links the memory to a scene ID supplied by the host application.
  locationId?: string; // Links the memory to a resolved location ID, never an inferred location name.
  eventId?: string; // Links the memory to a reversible story event in the world-state ledger.
  episodeId?: string; // Links this source-backed segment to one unique episodic occurrence.
  replacesMemoryId?: string; // Links an explicit correction or replacement to the memory it supersedes.
  sourceRefs: string[]; // Retains every contributing source reference when exact duplicates are consolidated.
  duplicateGroupId?: string; // Identifies an exact-duplicate group without deleting its underlying source records.
} // Ends MemoryRecord.

export interface MemoryIngestInput { // Defines the explicit metadata accepted when the host application records a turn or source passage.
  id: string; // Supplies a stable unique source-message or source-section identifier.
  sourceType: MemorySourceType; // Declares the source category so canon and generated dialogue receive different default treatment.
  text: string; // Supplies the exact original input without requiring the application to normalize it.
  sourceRevision?: string; // Optionally supplies a version, revision, ETag, or database revision from the host application.
  title?: string; // Optionally supplies a trusted title for the source section or memory.
  kind?: MemoryKind; // Optionally overrides local content classification when the application already knows the type.
  speakerId?: string; // Supplies a speaker only when attribution is known; this module never guesses the speaker.
  presentCharacterIds?: string[]; // Supplies scene presence for awareness only; it does not grant anyone knowledge of dialogue or private events.
  addresseeIds?: string[]; // Supplies explicitly resolved targets of dialogue or messages.
  entityIds?: string[]; // Supplies entity IDs explicitly linked to the memory by the app's entity-resolution stage.
  recognizedEntityIds?: string[]; // Supplies only entities the active character is explicitly known to recognize; mention detection is not enough.
  tags?: string[]; // Supplies curated tags for filtering and memory grouping.\n  lorebookStructure?: StructuredLoreEntry; // Supplies deterministic structure extracted from an immutable lorebook entry.
  access?: MemoryAccess; // Supplies exact witness, recipient, public, or private metadata from the app's knowledge layer.
  reviewStatus?: MemoryReviewStatus; // Allows the host app to approve, dispute, reject, or archive a record explicitly.
  confidence?: number; // Allows the host app to provide source confidence independently of importance.
  importanceOverride?: number; // Allows trusted manual curation to set importance directly.
  createdAt?: number; // Optionally supplies the app's recording timestamp for deterministic imports and tests.
  storyTime?: number; // Optionally supplies the fictional-world time separately from wall-clock recording time.
  validFrom?: number; // Optionally supplies the point at which a state or relationship became true in the story.
  validTo?: number; // Optionally supplies the point at which a state or relationship stopped being true.
  sceneId?: string; // Optionally links the input to the host application's stable scene identifier.
  locationId?: string; // Optionally links the input to a canonical location identifier.
  eventId?: string; // Optionally links the input to a world-state or knowledge-graph event.
  episodeId?: string; // Optionally links this source turn to one exact visit, journey, celebration, or other episodic record.
  segmentRecords?: boolean; // Controls whether mixed roleplay markup is split into separate records; defaults to true.
  entityRegistry?: EntityIdentityRegistry; // Optionally enables exact mention detection using the app's curated identity registry.
} // Ends MemoryIngestInput.

export interface MemoryAwarenessInput { // Defines the scene and attribution data used for deterministic awareness checks.
  text: string; // Supplies the exact latest turn to parse without rewriting it.
  activeSpeakerIds?: string[]; // Supplies known current speakers; an empty list means that the speaker is not attributed.
  presentCharacterIds?: string[]; // Supplies scene presence only; presence never grants knowledge or proves that dialogue was heard.
  recognizedEntityIds?: string[]; // Supplies entities the active POV explicitly recognizes.
  currentSceneId?: string; // Supplies the current scene identity when the app already knows it.
  currentLocationId?: string; // Supplies the current canonical location when the app already knows it.
  storyTime?: number; // Supplies the current fictional-world timestamp when known.
  addresseeIds?: string[]; // Supplies targets only when the application has resolved who the dialogue addresses.
  audienceIds?: string[]; // Supplies the exact audience only when the application has confirmed who received the information.
  entityRegistry?: EntityIdentityRegistry; // Optionally supplies curated canonical names and explicit aliases for deterministic mention detection.
} // Ends MemoryAwarenessInput.

export interface MemoryAwarenessFrame { // Returns parsed signals and explicit uncertainty for downstream planning and prompt construction.
  originalText: string; // Returns the original turn unchanged for the host application's roleplay model.
  parsed: RoleplayInputAnalysis; // Provides the lossless action/dialogue/narration analysis used by retrieval.
  activeSpeakerIds: string[]; // Returns only the speakers explicitly supplied by the application.
  presentCharacterIds: string[]; // Returns explicitly present characters without granting them dialogue knowledge.
  recognizedEntityIds: string[]; // Returns the explicitly known entity set for perspective-aware linking.
  mentionedEntities: { mention: string; resolution: MentionResolution }[]; // Returns exact canonical/alias mentions resolved through curated identities, including ambiguities.
  addresseeIds: string[]; // Returns explicitly resolved dialogue targets.
  audienceIds: string[]; // Returns the confirmed information audience, or an empty list when unknown.
  currentSceneId?: string; // Preserves the current scene ID when supplied.
  currentLocationId?: string; // Preserves the current location ID when supplied.
  storyTime?: number; // Preserves story time separately from wall-clock time.
  signals: { hasAction: boolean; hasDialogue: boolean; hasNarration: boolean; asksQuestion: boolean; containsCorrectionCue: boolean; containsPlanCue: boolean }; // Exposes small local signals that do not require a generative model.
  attribution: { speakerKnown: boolean; addresseeKnown: boolean; audienceKnown: boolean }; // Makes missing attribution explicit instead of silently guessing.
  warnings: string[]; // Explains which facts the host application must not infer from incomplete roleplay markup.
} // Ends MemoryAwarenessFrame.

export interface MemoryDuplicateCluster { // Groups exact duplicate records while preserving every original source record.
  id: string; // Supplies a stable cluster identifier derived from the conservative duplicate key.
  canonicalRecordId: string; // Identifies the deterministic representative used for display and indexing.
  memberRecordIds: string[]; // Lists all source records retained inside this exact-duplicate group.
  sourceRefs: string[]; // Lists all unique sources that independently contain the same memory.
  occurrenceCount: number; // Counts how many source records contributed to this group.
} // Ends MemoryDuplicateCluster.

export interface PotentialMemoryDuplicate { // Reports similar records for review without merging them automatically.
  leftId: string; // Identifies the first candidate memory.
  rightId: string; // Identifies the second candidate memory.
  similarity: number; // Stores token-set Jaccard similarity from zero to one.
  reason: string; // Explains that similarity is only a review hint, not proof of identical meaning.
} // Ends PotentialMemoryDuplicate.

export interface MemoryConsolidationResult { // Returns both safe exact duplicates and less certain similarity candidates.
  exactClusters: MemoryDuplicateCluster[]; // Contains only exact normalized matches with identical scope and time metadata.
  potentialDuplicates: PotentialMemoryDuplicate[]; // Contains similar text pairs that must remain separate until reviewed.
  retainedRecordCount: number; // Reports the full number of source records retained after analysis.
  displayRecordCount: number; // Reports how many representatives may be used for compact display without deleting originals.
} // Ends MemoryConsolidationResult.

export interface MemoryImportanceContext { // Supplies optional current-turn context for a deterministic importance estimate.
  now?: number; // Supplies wall-clock time for freshness scoring when an event timestamp is available.
  activeEntityIds?: string[]; // Supplies entities relevant to the current scene or query.
  recurrenceCount?: number; // Supplies the number of independent occurrences supporting this memory.
} // Ends MemoryImportanceContext.

const CORRECTION_CUE = /\b(bukan|tidak benar|nggak benar|salah|keliru|maksudku|maksud saya|sebenarnya|seharusnya|koreksi|ralat|not true|incorrect|wrong|correction|actually|i meant|should be)\b/iu; // Detects explicit correction language without attempting to decide which factual claim is correct.
const PLAN_CUE = /\b(mau|akan|rencana|berencana|ingin|bakal|nanti|going to|plan to|planning to|intend to|will|want to|hope to)\b/iu; // Detects possible future intentions but never marks a plan as completed.
const PREFERENCE_CUE = /\b(suka|menyukai|gemar|lebih suka|tidak suka|nggak suka|benci|prefer|likes?|loves?|dislikes?|hates?)\b/iu; // Detects preference language while keeping the statement's source and review status visible.
const RELATION_CUE = /\b(ayah|ibu|bapak|papah|mamah|suami|istri|anak|saudara|kakak|adik|menantu|father|mother|husband|wife|child|sibling|brother|sister|in-law)\b/iu; // Detects relationship vocabulary as a classification hint, not as authority to create a kinship edge.
const QUESTION_CUE = /[?？]/u; // Detects question punctuation without converting questions into factual memories.
const NUMBER_OR_DATE_CUE = /\d|\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|april|may|june|july|august|september|october|november|december)\b/iu; // Detects concrete quantities or dates as a mild specificity signal.
const PROPER_NAME_CUE = /\b[A-Z][\p{L}\p{M}'’-]+(?:\s+[A-Z][\p{L}\p{M}'’-]+){0,3}\b/u; // Detects likely proper-name patterns as a local specificity hint without resolving identity.

const clamp01 = (value: number): number => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)); // Clamps confidence and importance values into a safe normalized range.
const uniqueStrings = (values: string[] | undefined): string[] => [...new Set((values ?? []).map(value => value.trim()).filter(Boolean))].sort(); // Normalizes metadata lists deterministically while preserving the original text fields.
const normalizeForFingerprint = (value: string): string => value.normalize('NFKC').toLocaleLowerCase('id').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/gu, ' ').trim(); // Creates a comparison-only fingerprint while leaving the stored source text untouched.
const accessKey = (access: MemoryAccess): string => JSON.stringify({ visibility: access.visibility ?? null, knownBy: uniqueStrings(access.knownBy), witnessedBy: uniqueStrings(access.witnessedBy), toldTo: uniqueStrings(access.toldTo), factIds: uniqueStrings(access.factIds), eventId: access.eventId ?? null }); // Prevents consolidation across different audiences, facts, or event provenance.
const exactDuplicateKey = (record: MemoryRecord): string => [record.kind, record.reviewStatus, normalizeForFingerprint(record.text), record.storyTime ?? '', record.validFrom ?? '', record.validTo ?? '', record.sceneId ?? '', record.locationId ?? '', record.episodeId ?? '', record.speakerId ?? '', uniqueStrings(record.entityIds).join(','), accessKey(record.access)].join('\u001f'); // Builds a conservative grouping key that keeps separate time, scene, entity, speaker, and permission scopes apart.
const tokenizeForSimilarity = (value: string): Set<string> => new Set(normalizeForFingerprint(value).split(' ').filter(token => token.length > 1)); // Produces a small token set used only to suggest possible duplicate pairs.

export function classifyMemoryKind(text: string, segmentKind?: RoleplaySegmentKind, explicitKind?: MemoryKind): MemoryKind { // Classifies content with explicit metadata first and low-cost bilingual lexical rules second.
  if (explicitKind) return explicitKind; // Trusts the host application's explicit classification instead of overriding known metadata.
  if (CORRECTION_CUE.test(text)) return 'correction'; // Gives correction-like statements a distinct type so they can be reviewed and prioritized.
  if (PREFERENCE_CUE.test(text)) return 'preference'; // Marks expressed likes or dislikes as preference candidates rather than objective world facts.
  if (PLAN_CUE.test(text)) return 'plan'; // Keeps future intentions separate from completed events and current world state.
  if (segmentKind === 'action') return 'action'; // Treats explicit asterisk-wrapped roleplay actions as action records without deciding their world-state validity.
  if (segmentKind === 'dialogue' && RELATION_CUE.test(text)) return 'relationship'; // Marks relationship-bearing dialogue for review without inferring the actual relationship direction.
  if (segmentKind === 'dialogue') return 'dialogue'; // Preserves ordinary quoted speech as dialogue rather than converting it into canon.
  if (segmentKind === 'narration') return 'observation'; // Preserves unmarked narration as an observation candidate.
  return 'unknown'; // Refuses to invent a semantic category when there is no reliable local signal.
} // Ends classifyMemoryKind.

function phraseAppears(text: string, phrase: string): boolean { // Checks for a curated name or alias with Unicode-aware token boundaries.
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // Escapes regular-expression metacharacters from source-provided entity names.
  if (!escaped.trim()) return false; // Ignores blank aliases so they cannot match every piece of dialogue.
  try { return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(text); } catch { return text.toLocaleLowerCase('id').includes(phrase.toLocaleLowerCase('id')); } // Uses Unicode boundaries when supported and a conservative substring fallback otherwise.
} // Ends phraseAppears.

function detectCuratedMentions(text: string, registry?: EntityIdentityRegistry): { mention: string; resolution: MentionResolution }[] { // Finds only exact registered canonical names and explicit aliases, never honorifics inferred from family context.
  if (!registry) return []; // Returns no entity mentions when the host application has not supplied its identity registry.
  const candidates = new Map<string, { mention: string; kind: 'person' | 'organization' | 'asset' | 'location' | 'role' | 'unknown' }>(); // Deduplicates identical aliases while retaining the expected entity type for conservative resolution.
  for (const identity of registry.list()) { // Reads detached registered identities without modifying the registry.
    for (const name of [identity.canonicalName, ...identity.aliases.map(alias => alias.value)]) { // Checks canonical names and explicitly stored aliases only.
      if (phraseAppears(text, name)) candidates.set(name.normalize('NFKC').toLocaleLowerCase('id'), { mention: name, kind: identity.kind }); // Adds a mention candidate only when its full name or alias appears in the source text.
    } // Ends alias scan for one identity.
  } // Ends identity scan.
  return [...candidates.values()].sort((a, b) => a.mention.localeCompare(b.mention)).map(candidate => ({ mention: candidate.mention, resolution: registry.resolveMention(candidate.mention, { expectedKind: candidate.kind, allowHonorificPrefix: false }) })); // Returns resolved or ambiguous mentions without treating them as recognized-by-character or heard-by-character facts.
} // Ends detectCuratedMentions.

export function buildMemoryAwareness(input: MemoryAwarenessInput): MemoryAwarenessFrame { // Builds a deterministic awareness frame from the original turn and host-supplied state.
  const parsed = parseRoleplayInput(input.text); // Splits explicit action, dialogue, and narration while retaining the exact original input.
  const activeSpeakerIds = uniqueStrings(input.activeSpeakerIds); // Retains only speakers explicitly identified by the host application.
  const presentCharacterIds = uniqueStrings(input.presentCharacterIds); // Retains scene presence separately from who heard or knows information.
  const recognizedEntityIds = uniqueStrings(input.recognizedEntityIds); // Retains only entities the active perspective explicitly recognizes.
  const mentionedEntities = detectCuratedMentions(input.text, input.entityRegistry); // Detects exact curated mentions while keeping mention resolution separate from character recognition.
  const addresseeIds = uniqueStrings(input.addresseeIds); // Retains only addressees resolved by the application's dialogue parser or user metadata.
  const audienceIds = uniqueStrings(input.audienceIds); // Retains only confirmed recipients and never substitutes everyone present in the scene.
  const signals = { hasAction: parsed.hasAction, hasDialogue: parsed.hasDialogue, hasNarration: parsed.hasNarration, asksQuestion: parsed.dialogueIsQuestion || QUESTION_CUE.test(input.text), containsCorrectionCue: CORRECTION_CUE.test(input.text), containsPlanCue: PLAN_CUE.test(input.text) }; // Exposes inexpensive local signals without calling a large model.
  const warnings: string[] = []; // Collects actionable warnings for the host integration and prompt builder.
  if (parsed.hasDialogue && activeSpeakerIds.length === 0) warnings.push('Dialogue exists but no speaker ID was supplied; do not attribute the dialogue to the player or an NPC by guessing.'); // Prevents dialogue from being assigned to an assumed speaker.
  if (parsed.hasDialogue && addresseeIds.length === 0) warnings.push('Dialogue exists but no addressee ID was supplied; do not assume a named character was being spoken to.'); // Prevents a mentioned person from automatically becoming the recipient.
  if (parsed.hasDialogue && audienceIds.length === 0) warnings.push('No confirmed dialogue audience was supplied; scene presence alone does not prove that anyone heard the line.'); // Prevents the classic presence-equals-knowledge leak.
  if (mentionedEntities.some(item => item.resolution.status === 'ambiguous')) warnings.push('At least one mentioned name or alias is ambiguous and resolves to multiple entities; do not select a character until it is disambiguated.'); // Prevents ambiguous aliases from silently attaching memories to the wrong character.
  if (signals.containsPlanCue) warnings.push('The turn contains possible intention language; do not activate a plan or move characters until the host records a completed event.'); // Separates planned actions from completed world-state transitions.
  if (signals.containsCorrectionCue) warnings.push('The turn contains correction language; preserve the correction source and reconcile conflicting claims instead of silently overwriting history.'); // Routes corrections through the contradiction ledger rather than blind text replacement.
  return { originalText: input.text, parsed, activeSpeakerIds, presentCharacterIds, recognizedEntityIds, mentionedEntities, addresseeIds, audienceIds, currentSceneId: input.currentSceneId, currentLocationId: input.currentLocationId, storyTime: input.storyTime, signals, attribution: { speakerKnown: activeSpeakerIds.length > 0, addresseeKnown: addresseeIds.length > 0, audienceKnown: audienceIds.length > 0 }, warnings }; // Returns a complete frame while keeping unprovided attribution explicitly unknown.
} // Ends buildMemoryAwareness.

function inferEvidenceClass(sourceType: MemorySourceType, segmentKind?: RoleplaySegmentKind): MemoryEvidenceClass { // Assigns an evidence label based on source and segment type without claiming truth certainty.
  if (sourceType === 'immutable-lorebook') return 'canon'; // Identifies the lorebook as the trusted source of canon while preserving its exact text.
  if (sourceType === 'manual') return 'manual'; // Identifies trusted hand-curated memory entries.
  if (sourceType === 'derived') return 'derived'; // Marks generated structure as derived rather than original evidence.
  if (segmentKind === 'action') return 'player-action'; // Marks explicit action markup as player-authored action evidence.
  if (segmentKind === 'dialogue') return 'dialogue'; // Marks quoted speech as a statement made by a speaker, not automatically as objective truth.
  if (segmentKind === 'narration') return 'narration'; // Marks unquoted narrative text separately from dialogue and actions.
  return 'reported'; // Uses a conservative reported label when the source segment has no stronger category.
} // Ends inferEvidenceClass.

function defaultReviewStatus(input: MemoryIngestInput): MemoryReviewStatus { // Chooses a cautious review state based on the source category.
  if (input.reviewStatus) return input.reviewStatus; // Uses an explicit host-app decision when one exists.
  if (input.sourceType === 'immutable-lorebook' || input.sourceType === 'manual') return 'accepted'; // Treats imported canon and curated manual records as accepted source material.
  return 'candidate'; // Keeps live chat and assistant-generated statements as candidates until the application or reviewer approves them.
} // Ends defaultReviewStatus.

export function createMemoryRecords(input: MemoryIngestInput): { records: MemoryRecord[]; awareness: MemoryAwarenessFrame } { // Converts one source message into auditable memory candidates and a separate awareness frame.
  if (!input.id.trim()) throw new Error('Memory ingestion requires a stable source ID.'); // Rejects records that cannot be updated, traced, or rolled back safely.
  if (!input.text.trim()) throw new Error('Memory ingestion requires non-empty source text.'); // Prevents an empty edit from unintentionally deleting the previous memory segments for this source.
  const createdAt = input.createdAt ?? Date.now(); // Uses the supplied deterministic clock or records the current wall-clock time once.
  const parsed = parseRoleplayInput(input.text); // Parses explicit roleplay segments without changing the complete source message.
  const segments: RoleplaySegment[] = input.segmentRecords === false ? [{ kind: 'narration', text: input.text, start: 0, end: input.text.length }] : parsed.segments.length ? parsed.segments : [{ kind: 'narration', text: input.text, start: 0, end: input.text.length }]; // Uses parser segments by default and retains a whole-message record when segmentation is disabled or unnecessary.
  const reviewStatus = defaultReviewStatus(input); // Determines whether records are accepted canon or unreviewed candidates.
  const records = segments.filter(segment => segment.text.trim().length > 0).map((segment, index): MemoryRecord => { // Creates one record for each non-empty roleplay segment while retaining the original full text.
    const kind = classifyMemoryKind(segment.text, segment.kind, input.kind); // Applies explicit classification first and conservative local classification second.
    const segmentId = `${input.id}:segment:${segment.start}:${segment.end}:${index}`; // Builds a stable ID from the source ID and parser offsets for deterministic incremental updates.
    const access: MemoryAccess = { visibility: input.access?.visibility, knownBy: uniqueStrings(input.access?.knownBy), witnessedBy: uniqueStrings(input.access?.witnessedBy), toldTo: uniqueStrings(input.access?.toldTo), factIds: uniqueStrings(input.access?.factIds), eventId: input.access?.eventId ?? input.eventId }; // Copies only explicit access grants; it never turns presence or dialogue mentions into grants.
    return { id: segmentId, sourceId: input.id, sourceRevision: input.sourceRevision, sourceType: input.sourceType, sourceText: input.text, text: segment.text, title: input.title, kind, evidenceClass: inferEvidenceClass(input.sourceType, segment.kind), segmentKind: segment.kind, segmentStart: segment.start, segmentEnd: segment.end, speakerId: input.speakerId, addresseeIds: uniqueStrings(input.addresseeIds), entityIds: uniqueStrings(input.entityIds), tags: uniqueStrings(input.tags), lorebookStructure: input.lorebookStructure ? { ...input.lorebookStructure, participants: [...input.lorebookStructure.participants], fields: input.lorebookStructure.fields.map(field => ({ ...field })), searchTags: [...input.lorebookStructure.searchTags], extraction: { ...input.lorebookStructure.extraction } } : undefined, access, reviewStatus, confidence: clamp01(input.confidence ?? (input.sourceType === 'immutable-lorebook' || input.sourceType === 'manual' ? 1 : 0.65)), importanceOverride: input.importanceOverride === undefined ? undefined : clamp01(input.importanceOverride), createdAt, storyTime: input.storyTime, validFrom: input.validFrom, validTo: input.validTo, sceneId: input.sceneId, locationId: input.locationId, eventId: input.eventId, episodeId: input.episodeId, sourceRefs: [input.id] }; // Stores the exact segment and its complete provenance while copying only explicitly supplied metadata.
  }); // Finishes creating source-backed memory records.
  const awareness = buildMemoryAwareness({ text: input.text, activeSpeakerIds: input.speakerId ? [input.speakerId] : [], presentCharacterIds: input.presentCharacterIds, recognizedEntityIds: input.recognizedEntityIds, entityRegistry: input.entityRegistry, currentSceneId: input.sceneId, currentLocationId: input.locationId, storyTime: input.storyTime, addresseeIds: input.addresseeIds, audienceIds: [...(input.access?.witnessedBy ?? []), ...(input.access?.toldTo ?? [])] }); // Builds awareness from only the speaker, recipients, entities, and scene data the host explicitly supplied.
  return { records, awareness }; // Returns memory candidates separately from the current-turn awareness analysis.
} // Ends createMemoryRecords.

export function scoreMemoryImportance(record: MemoryRecord, context: MemoryImportanceContext = {}): number { // Computes explainable memory priority using rules rather than model inference.
  if (record.importanceOverride !== undefined) return clamp01(record.importanceOverride); // Honors a trusted explicit importance override before applying automatic heuristics.
  const baseByKind: Record<MemoryKind, number> = { canon: 0.95, correction: 0.98, profile: 0.9, relationship: 0.88, preference: 0.84, state: 0.82, event: 0.72, action: 0.62, observation: 0.58, plan: 0.55, dialogue: 0.34, unknown: 0.2 }; // Assigns transparent starting values that favor stable identity and correction records over transient conversation.
  let score = baseByKind[record.kind]; // Starts with the base importance for the classified memory type.
  if (record.sourceType === 'immutable-lorebook') score += 0.08; // Gives source canon a small reliability/importance lift without bypassing conflicting-claim checks.
  if (record.sourceType === 'manual') score += 0.06; // Gives curated manual entries a small lift because a human explicitly entered them.
  if (record.sourceType === 'user-turn' && record.segmentKind === 'action') score += 0.05; // Gives player-authored actions a modest relevance lift while retaining their review state.
  if (CORRECTION_CUE.test(record.text)) score = Math.max(score, 0.96); // Prioritizes explicit corrections so known continuity mistakes can be fixed quickly.
  if (record.entityIds.length > 0) score += Math.min(0.08, record.entityIds.length * 0.025); // Rewards memories linked to explicitly resolved entities because they are easier to retrieve accurately.
  if (record.addresseeIds.length > 0 || record.speakerId) score += 0.025; // Rewards dialogue with known attribution without inventing any missing speaker or audience.
  if (record.locationId || record.sceneId) score += 0.025; // Rewards scene-grounded memories that can support continuity decisions.
  if (NUMBER_OR_DATE_CUE.test(record.text)) score += 0.025; // Rewards concrete quantities and date references as potentially useful continuity details.
  if (PROPER_NAME_CUE.test(record.text)) score += 0.025; // Rewards likely named entities as a weak signal without treating the pattern as entity resolution.
  if (context.activeEntityIds?.some(id => record.entityIds.includes(id))) score += 0.08; // Gives a contextual lift when the current query or scene explicitly uses one of the memory's entity IDs.
  const recurrence = Math.max(1, Math.floor(context.recurrenceCount ?? 1)); // Normalizes the optional recurrence count and prevents zero or negative values.
  score += Math.min(0.09, Math.log2(recurrence) * 0.025); // Rewards independent recurrence with diminishing returns so repeated spam cannot dominate memory selection.
  score *= 0.55 + clamp01(record.confidence) * 0.45; // Factors source confidence into priority without confusing confidence with factual certainty.
  if (record.reviewStatus === 'candidate') score *= 0.82; // Labels unreviewed content as lower priority than accepted memories.
  if (record.reviewStatus === 'disputed') score *= 0.25; // Strongly demotes disputed records while leaving them available for explicit audit views.
  if (record.reviewStatus === 'rejected' || record.reviewStatus === 'archived') return 0; // Excludes rejected and archived memories from normal memory selection.
  if (context.now !== undefined && record.createdAt > 0) { const ageDays = Math.max(0, (context.now - record.createdAt) / 86_400_000); score *= 0.9 + 0.1 * Math.exp(-ageDays / 90); } // Applies only a mild freshness adjustment so durable facts do not decay away with time.
  return clamp01(score); // Returns a bounded deterministic score suitable for sorting and explainable diagnostics.
} // Ends scoreMemoryImportance.

export function consolidateMemories(records: MemoryRecord[], options: { similarityThreshold?: number; maxComparisons?: number } = {}): MemoryConsolidationResult { // Finds safe exact duplicates and possible near-duplicates without erasing source records.
  const exactBuckets = new Map<string, MemoryRecord[]>(); // Groups records by exact text and identical epistemic, temporal, entity, and access scope.
  for (const record of records) { // Examines each original record exactly once for exact-duplicate grouping.
    if (record.reviewStatus === 'rejected' || record.reviewStatus === 'archived') continue; // Keeps rejected and archived records out of normal compact display groups.
    const key = exactDuplicateKey(record); // Creates a conservative key that includes speaker, scene, time, and permission provenance.
    const bucket = exactBuckets.get(key) ?? []; // Reuses an existing duplicate bucket or creates a new one.
    bucket.push(record); // Adds the source record without changing or deleting it.
    exactBuckets.set(key, bucket); // Stores the bucket for deterministic consolidation output.
  } // Finishes exact duplicate grouping.
  const exactClusters: MemoryDuplicateCluster[] = []; // Collects only groups with two or more source records.
  for (const [key, members] of exactBuckets) { // Converts duplicate buckets into stable cluster records.
    if (members.length < 2) continue; // Leaves unique records outside duplicate groups.
    const sorted = [...members].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)); // Chooses a deterministic representative without claiming that it is more truthful.
    const canonicalRecordId = sorted[0].id; // Selects the earliest source record as the display representative while retaining all members.
    const id = `memdup:${hashText(key)}`; // Creates a compact deterministic cluster ID from the complete duplicate key.
    exactClusters.push({ id, canonicalRecordId, memberRecordIds: sorted.map(record => record.id), sourceRefs: [...new Set(sorted.flatMap(record => record.sourceRefs))].sort(), occurrenceCount: sorted.length }); // Preserves every source ID and source reference in the result.
  } // Finishes exact cluster creation.
  const active = records.filter(record => record.reviewStatus !== 'rejected' && record.reviewStatus !== 'archived'); // Builds the candidate set for near-duplicate suggestions.
  const threshold = clamp01(options.similarityThreshold ?? 0.88); // Uses a high default threshold so the review queue contains only strongly similar pairs.
  const maxComparisons = Math.max(0, Math.floor(options.maxComparisons ?? 10_000)); // Bounds comparison work so large campaigns cannot trigger uncontrolled quadratic scans.
  const potentialDuplicates: PotentialMemoryDuplicate[] = []; // Collects near-duplicate suggestions that require human or trusted-system review.
  let comparisons = 0; // Tracks comparison work to enforce the configured cost ceiling.
  for (let leftIndex = 0; leftIndex < active.length && comparisons < maxComparisons; leftIndex++) { // Visits candidate pairs in stable source order until the comparison budget is exhausted.
    const left = active[leftIndex]; // Reads the first candidate for this pair.
    const leftTokens = tokenizeForSimilarity(left.text); // Tokenizes the left text only for approximate duplicate detection.
    if (leftTokens.size === 0) continue; // Skips empty or punctuation-only content.
    for (let rightIndex = leftIndex + 1; rightIndex < active.length && comparisons < maxComparisons; rightIndex++) { // Compares only later records so each pair is examined at most once.
      const right = active[rightIndex]; // Reads the second candidate for this pair.
      comparisons++; // Counts every pair inspection so the configured CPU ceiling also covers rejected scope comparisons.
      if (left.kind !== right.kind || accessKey(left.access) !== accessKey(right.access)) continue; // Refuses to compare different semantic categories or access scopes as potential merge candidates.
      if (left.storyTime !== right.storyTime || left.sceneId !== right.sceneId || left.locationId !== right.locationId) continue; // Keeps memories from different story moments or scenes separate even when their wording is similar.
      if (left.entityIds.join('|') !== right.entityIds.join('|')) continue; // Requires identical explicit entity links before suggesting a near-duplicate pair.
      const rightTokens = tokenizeForSimilarity(right.text); // Tokenizes the right text for token-set comparison.
      if (rightTokens.size === 0) continue; // Skips empty or punctuation-only content.
      let intersection = 0; // Counts tokens that occur in both memories.
      for (const token of leftTokens) if (rightTokens.has(token)) intersection++; // Measures token overlap without rewriting either memory.
      const union = new Set([...leftTokens, ...rightTokens]).size; // Counts all unique tokens across both records.
      const similarity = union ? intersection / union : 0; // Calculates Jaccard similarity as a review hint, not a semantic truth score.
      if (similarity >= threshold && normalizeForFingerprint(left.text) !== normalizeForFingerprint(right.text)) potentialDuplicates.push({ leftId: left.id, rightId: right.id, similarity, reason: 'High token overlap only; keep both records until a trusted reviewer confirms they mean the same thing.' }); // Reports high-overlap non-identical text without merging facts or resolving contradictions.
    } // Ends inner pair loop.
  } // Ends bounded near-duplicate analysis.
  exactClusters.sort((a, b) => a.id.localeCompare(b.id)); // Orders exact clusters deterministically for stable snapshots and tests.
  potentialDuplicates.sort((a, b) => b.similarity - a.similarity || a.leftId.localeCompare(b.leftId) || a.rightId.localeCompare(b.rightId)); // Sorts review candidates by similarity and stable IDs.
  return { exactClusters, potentialDuplicates, retainedRecordCount: records.length, displayRecordCount: records.length - exactClusters.reduce((sum, cluster) => sum + cluster.memberRecordIds.length - 1, 0) }; // Reports compact display size while retaining all original records.
} // Ends consolidateMemories.

export function memoryRecordToChunk(record: MemoryRecord, displayOrder?: number): Chunk { // Converts one memory into the existing retrieval chunk shape without changing its text.
  const knowledge: ChunkKnowledgeMetadata = { visibility: record.access.visibility, knownBy: uniqueStrings(record.access.knownBy), witnessedBy: uniqueStrings(record.access.witnessedBy), toldTo: uniqueStrings(record.access.toldTo), factIds: uniqueStrings(record.access.factIds), eventId: record.access.eventId ?? record.eventId }; // Maps explicit access metadata into the existing hard-permission-filter contract.
  const keys = [...new Set([...record.tags, ...record.entityIds, ...(record.locationId ? [record.locationId] : [])])]; // Uses curated tags, canonical entity IDs, and an explicitly resolved location ID as search triggers without generating aliases.
  return { id: record.id, title: record.title, text: record.text, keys, order: displayOrder ?? record.storyTime ?? record.validFrom ?? record.createdAt, kind: `memory:${record.kind}:${record.reviewStatus}`, source: record.sourceId, knowledge }; // Preserves source IDs and review status so retrieval can filter and label each memory safely.
} // Ends memoryRecordToChunk.

export function renderMemoryForPrompt(record: MemoryRecord, options: { includeSource?: boolean; includeTime?: boolean } = {}): string { // Renders an auditable memory line without paraphrasing or summarizing the original content.
  const labels = [`kind=${record.kind}`, `status=${record.reviewStatus}`, `evidence=${record.evidenceClass}`]; // Labels the type and epistemic state so a model cannot mistake dialogue for objective canon.
  if (options.includeTime !== false && record.storyTime !== undefined) labels.push(`storyTime=${record.storyTime}`); // Adds fictional-world time only when the caller requests it and the source supplied it.
  if (options.includeSource !== false) labels.push(`source=${record.sourceId}`); // Adds provenance by default so downstream reviewers can trace the memory.
  return `[${labels.join('; ')}] ${record.text}`; // Returns the exact stored memory text after its structured metadata label.
} // Ends renderMemoryForPrompt.

export function hashText(value: string): string { // Computes a deterministic non-cryptographic fingerprint for local change detection.
  let hash = 0x811c9dc5; // Starts with the FNV-1a 32-bit offset basis.
  for (let index = 0; index < value.length; index++) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 0x01000193) >>> 0; } // Applies the FNV-1a byte-mixing step using JavaScript's integer multiplication semantics.
  return hash.toString(16).padStart(8, '0'); // Returns a fixed-width hexadecimal fingerprint for equality checks, not security or tamper-proofing.
} // Ends hashText.
