/**
 * knowledgeGraph.ts
 * ---------------------------------------------------------------------------
 * Local entity/relationship graph plus strict character-knowledge ledger.
 *
 * Safety invariant for roleplay continuity:
 *   being mentioned in an event is NOT being present;
 *   being present is NOT witnessing every fact;
 *   a fact becomes character knowledge only through an explicit grant:
 *   witnessed, told, read, or explicitly public.
 *
 * The graph is derived data. It never rewrites the source lorebook.
 */

import type { LorebookCatalog, CharacterRecord, AssetRecord } from './entityCatalog';
import type { Chunk, ChunkKnowledgeMetadata } from './lorebookSearch';
import { tokenize, fold } from './lang';

export type KnowledgeBasis = 'self' | 'witnessed' | 'heard' | 'told' | 'read' | 'public' | 'manual' | 'reported' | 'rumor' | 'inferred';
export type KnowledgeEpistemicStatus = 'confirmed' | 'reported' | 'rumor' | 'inference';
export type KnowledgeVisibility = 'private' | 'public' | 'narrator-only';
export type GraphNodeType = 'character' | 'asset' | 'organization' | 'location' | 'event' | 'concept';
export type GraphPredicate =
  | 'OWNS' | 'ASSIGNED_TO' | 'OPERATES' | 'LOCATED_IN' | 'WORKS_FOR'
  | 'RELATED_TO' | 'PARENT_OF' | 'CHILD_OF' | 'SPOUSE_OF' | 'FRIEND_OF'
  | 'WITNESSED' | 'TOLD' | 'READ' | 'PARTICIPATED_IN' | 'CUSTOM';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  aliases: string[];
  source?: string;
}

export interface GraphEdge {
  id: string;
  from: string;
  predicate: GraphPredicate;
  to: string;
  /** Human-readable relation details; not assumed to be public knowledge. */
  label?: string;
  source?: string;
  confidence: number;
  visibility: KnowledgeVisibility;
}

export interface KnowledgeFact {
  id: string;
  subjectId: string;
  predicate: string;
  objectId?: string;
  objectLabel: string;
  text: string;
  source?: string;
  sourceChunkIds?: string[];
  confidence: number;
  visibility: KnowledgeVisibility;
}

export interface KnowledgeEventInput {
  id: string;
  title: string;
  summary?: string;
  time?: string | number;
  place?: string;
  /** Participation does not automatically mean the character heard/saw all facts. */
  participantIds?: string[];
  /** Explicit direct witnesses. Only the event summary is granted by default. */
  witnessedBy?: string[];
  /** Characters explicitly told about the event when it occurred. */
  toldTo?: string[];
  /** Explicit facts that are safe to share with each named witness. */
  facts?: KnowledgeFact[];
  visibility?: KnowledgeVisibility;
  sourceChunkIds?: string[];
  /** Existing event-local facts referenced by this event; distinct from facts created here. */
  factIds?: string[];
  source?: string;
}

export interface KnowledgeEvent extends KnowledgeEventInput {
  visibility: KnowledgeVisibility;
  facts: KnowledgeFact[];
}

export interface KnowledgeUtteranceInput {
  id: string;
  speakerId: string;
  text: string;
  /** Only characters who actually heard the whole utterance. Scene presence is not enough. */
  heardBy: string[];
  /** Optional fact-level details actually conveyed in this utterance. */
  facts?: KnowledgeFact[];
  factIds?: string[];
  participantIds?: string[];
  time?: string | number;
  place?: string;
  /** Use public only for an explicitly public/broadcast statement. Defaults to private. */
  visibility?: KnowledgeVisibility;
  sourceChunkIds?: string[];
  /** Listeners who also recognized the speaker's identity. */
  identifiedSpeakerTo?: string[];
}

export interface KnowledgeObservationInput {
  id: string;
  observerId: string;
  title: string;
  summary?: string;
  /** Exact facts the observer perceived; do not include off-screen details. */
  facts?: KnowledgeFact[];
  factIds?: string[];
  participantIds?: string[];
  time?: string | number;
  place?: string;
  sourceChunkIds?: string[];
}

export interface KnowledgeGrantInput {
  characterId: string;
  knowledgeId: string;
  basis: Exclude<KnowledgeBasis, 'self'>;
  /** For `told`, the character who communicated the information. */
  fromCharacterId?: string;
  /** Supporting source/event text or application audit reference. */
  evidence?: string;
  confidence?: number;
  turn?: number;
  /** Event/turn that caused this grant; used to revoke knowledge on rewind. */
  sourceEventId?: string;
  epistemicStatus?: KnowledgeEpistemicStatus;
  basedOnKnowledgeIds?: string[];
}

export interface KnowledgeGrant extends KnowledgeGrantInput {
  grantedAt: number;
}

export interface GraphSearchHit {
  id: string;
  kind: 'character' | 'asset' | 'fact' | 'event';
  label: string;
  score: number;
  reason: string[];
}

export interface LegacyKnowledgeGraphSnapshot {
  version: 1;
  nodes: GraphNode[]; edges: GraphEdge[]; facts: KnowledgeFact[]; events: KnowledgeEvent[]; grants: KnowledgeGrant[];
  characterProfiles?: CharacterRecord[]; assetRecords?: AssetRecord[];
}
export interface KnowledgeGraphSnapshot {
  version: 2;
  nodes: GraphNode[];
  edges: GraphEdge[];
  facts: KnowledgeFact[];
  events: KnowledgeEvent[];
  grants: KnowledgeGrant[];
  /** Runtime-created character/inventory records; optional for older snapshots. */
  characterProfiles?: CharacterRecord[];
  assetRecords?: AssetRecord[];
}

const norm = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const uniq = <T>(xs: T[]) => [...new Set(xs)];
const profileFactId = (characterId: string) => `profile:${characterId}`;
const characterFieldFactId = (characterId: string, field: string) => `character:${characterId}:field:${field}`;
const assetFactId = (assetId: string) => `asset:${assetId}:details`;
const assetOwnershipFactId = (assetId: string) => `asset:${assetId}:ownership`;
const assetLocationFactId = (assetId: string) => `asset:${assetId}:location`;
const identityFactId = (characterId: string) => `identity:${characterId}`;

function relationFromText(text: string): { predicate: GraphPredicate; target: string } | null {
  const patterns: [RegExp, GraphPredicate][] = [
    [/\b(?:istri|wife)\s*(?:dari|of)?\s*([^,.;|]+)/i, 'SPOUSE_OF'],
    [/\b(?:suami|husband)\s*(?:dari|of)?\s*([^,.;|]+)/i, 'SPOUSE_OF'],
    [/\b(?:ayah|father)\s*(?:dari|of)?\s*([^,.;|]+)/i, 'PARENT_OF'],
    [/\b(?:ibu|mother)\s*(?:dari|of)?\s*([^,.;|]+)/i, 'PARENT_OF'],
    [/\b(?:putra|putri|anak)\s+(?:dari|of)\s*([^,.;|]+)/i, 'CHILD_OF'],
    [/\b(?:sepupu|cousin)\s+(?:dari|of)\s*([^,.;|]+)/i, 'RELATED_TO'],
    [/\b(?:sahabat|friend)\s+(?:karib\s+)?(?:dari|of|dengan)?\s*([^,.;|]+)/i, 'FRIEND_OF'],
  ];
  for (const [re, predicate] of patterns) {
    const m = re.exec(text);
    if (m?.[1]) return { predicate, target: m[1].trim() };
  }
  return null;
}

export class RoleplayKnowledgeGraph {
  private nodes = new Map<string, GraphNode>();
  private edges = new Map<string, GraphEdge>();
  private facts = new Map<string, KnowledgeFact>();
  private events = new Map<string, KnowledgeEvent>();
  private grants = new Map<string, KnowledgeGrant>();
  private characterProfiles = new Map<string, CharacterRecord>();
  private assetRecords = new Map<string, AssetRecord>();
  /** O(1) membership index; a long-running RP shouldn't scan every grant per candidate. */
  private grantedByCharacter = new Map<string, Set<string>>();
  private nextGrant = 1;

  constructor(catalog?: LorebookCatalog) {
    if (catalog) this.ingestCatalog(catalog);
  }

  static fromCatalog(catalog: LorebookCatalog): RoleplayKnowledgeGraph {
    return new RoleplayKnowledgeGraph(catalog);
  }

  private putNode(node: GraphNode): void {
    const old = this.nodes.get(node.id);
    if (!old) this.nodes.set(node.id, { ...node, aliases: uniq(node.aliases) });
    else this.nodes.set(node.id, { ...old, ...node, aliases: uniq([...old.aliases, ...node.aliases]) });
  }

  private putEdge(edge: GraphEdge): void {
    this.edges.set(edge.id, edge);
  }

  private putFact(fact: KnowledgeFact): void {
    this.facts.set(fact.id, fact);
  }

  private grant(input: KnowledgeGrantInput): void {
    if (this.nodes.get(input.characterId)?.type !== 'character') {
      throw new Error(`Unknown knowledge recipient: ${input.characterId}. Register the character before granting knowledge.`);
    }
    if (input.sourceEventId && !this.events.has(input.sourceEventId)) {
      throw new Error(`Unknown grant source event: ${input.sourceEventId}`);
    }
    const key = `${input.characterId}|${input.knowledgeId}|${input.basis}|${input.fromCharacterId ?? ''}|${input.sourceEventId ?? ''}`;
    const old = this.grants.get(key);
    if (old) {
      old.confidence = Math.max(old.confidence ?? 0, input.confidence ?? 1);
      old.evidence ??= input.evidence;
      return;
    }
    const epistemicStatus=input.epistemicStatus ?? (input.basis==='rumor' ? 'rumor' : input.basis==='inferred' ? 'inference' : ['reported','told','heard','read'].includes(input.basis) ? 'reported' : 'confirmed');
    this.grants.set(key, { ...input, epistemicStatus, basedOnKnowledgeIds:uniq(input.basedOnKnowledgeIds ?? []), confidence: input.confidence ?? 1, grantedAt: this.nextGrant++ });
    let set = this.grantedByCharacter.get(input.characterId);
    if (!set) this.grantedByCharacter.set(input.characterId, (set = new Set()));
    set.add(input.knowledgeId);
  }

  /** Register an NPC created during the roleplay; no other character learns their profile automatically. */
  registerCharacter(input: {
    id: string;
    name: string;
    aliases?: string[];
    age?: string;
    role?: string;
    relationships?: string[];
    facts?: string[];
    source?: string;
    confidence?: number;
  }): GraphNode {
    const confidence = input.confidence ?? 1;
    const character: CharacterRecord = {
      id: input.id,
      name: input.name,
      aliases: input.aliases ?? [],
      age: input.age,
      role: input.role,
      relationships: input.relationships ?? [],
      facts: input.facts ?? [],
      source: input.source ?? 'runtime',
      confidence,
    };
    this.putNode({ id: character.id, type: 'character', label: character.name, aliases: character.aliases, source: character.source });
    this.characterProfiles.set(character.id, character);
    this.putFact({
      id: identityFactId(character.id), subjectId: character.id, predicate: 'HAS_IDENTITY', objectLabel: character.name,
      text: `${character.name} ${character.aliases.join(' ')}`, source: character.source, confidence, visibility: 'private',
    });
    this.putFact({
      id: profileFactId(character.id), subjectId: character.id, predicate: 'HAS_PROFILE', objectLabel: character.name,
      text: [character.name, character.age, character.role, ...character.relationships, ...character.facts].filter(Boolean).join('. '),
      source: character.source, confidence, visibility: 'private',
    });
    const fields: [string, string][] = [
      ['age', character.age ?? ''], ['role', character.role ?? ''],
      ['relationships', character.relationships.join('. ')], ['facts', character.facts.join('. ')],
    ];
    for (const [field, value] of fields) if (value) this.putFact({
      id: characterFieldFactId(character.id, field), subjectId: character.id, predicate: `PROFILE_${field.toUpperCase()}`,
      objectLabel: field, text: `${character.name} ${field}: ${value}`, source: character.source, confidence, visibility: 'private',
    });
    return this.nodes.get(character.id)!;
  }

  ingestCatalog(catalog: LorebookCatalog): void {
    for (const c of catalog.characters) {
      this.characterProfiles.set(c.id, c);
      this.putNode({ id: c.id, type: 'character', label: c.name, aliases: c.aliases, source: c.source });
      this.putFact({
        id: identityFactId(c.id), subjectId: c.id, predicate: 'HAS_IDENTITY', objectLabel: c.name,
        text: `${c.name} ${c.aliases.join(' ')}`, source: c.source, confidence: c.confidence, visibility: 'private',
      });
      this.putFact({
        id: profileFactId(c.id), subjectId: c.id, predicate: 'HAS_PROFILE', objectLabel: c.name,
        text: [c.name, c.age, c.role, ...c.relationships, ...c.facts].filter(Boolean).join('. '),
        source: c.source, confidence: c.confidence, visibility: 'private',
      });
      const fields: [string, string][] = [
        ['age', c.age ?? ''], ['role', c.role ?? ''],
        ['relationships', c.relationships.join('. ')], ['facts', c.facts.join('. ')],
      ];
      for (const [field, value] of fields) if (value) this.putFact({
        id: characterFieldFactId(c.id, field), subjectId: c.id, predicate: `PROFILE_${field.toUpperCase()}`,
        objectLabel: field, text: `${c.name} ${field}: ${value}`, source: c.source,
        confidence: c.confidence, visibility: 'private',
      });
    }
    for (const a of catalog.assets) this.ingestAsset(a);

    // Relationship statements become canonical graph edges/facts, but remain
    // private until the app explicitly grants a character this knowledge.
    for (const c of catalog.characters) {
      for (let i = 0; i < c.relationships.length; i++) {
        const rel = c.relationships[i];
        const parsed = relationFromText(rel);
        if (!parsed) continue;
        const targetNode = this.findCharacterByName(parsed.target);
        const targetId = targetNode?.id ?? `unresolved:${norm(parsed.target).replace(/\s+/g, '-')}`;
        if (!this.nodes.has(targetId)) this.putNode({ id: targetId, type: 'concept', label: parsed.target, aliases: [] });
        const id = `relation:${c.id}:${parsed.predicate}:${targetId}:${i}`;
        this.putEdge({ id, from: c.id, predicate: parsed.predicate, to: targetId, label: rel, source: c.source, confidence: c.confidence, visibility: 'private' });
        this.putFact({ id, subjectId: c.id, predicate: parsed.predicate, objectId: targetId, objectLabel: parsed.target, text: `${c.name} ${parsed.predicate} ${parsed.target}. ${rel}`, source: c.source, confidence: c.confidence, visibility: 'private' });
      }
    }
  }

  registerAsset(asset: AssetRecord): AssetRecord {
    if (this.assetRecords.has(asset.id)) throw new Error(`Asset already exists: ${asset.id}. Use a new stable ID for a different physical item.`);
    this.ingestAsset(asset);
    return asset;
  }

  getCharacterProfile(id: string): CharacterRecord | undefined { return this.characterProfiles.get(id); }
  allCharacterProfiles(): CharacterRecord[] { return [...this.characterProfiles.values()]; }
  getAssetRecord(id: string): AssetRecord | undefined { return this.assetRecords.get(id); }
  allAssetRecords(): AssetRecord[] { return [...this.assetRecords.values()]; }

  private ingestAsset(a: AssetRecord): void {
    this.assetRecords.set(a.id, a);
    this.putNode({ id: a.id, type: 'asset', label: a.name, aliases: [a.normalizedName], source: a.evidence[0] });
    if (a.ownerId) {
      if (!this.nodes.has(a.ownerId)) this.putNode({ id: a.ownerId, type: a.ownerKind === 'organization' ? 'organization' : 'concept', label: a.ownerName ?? a.ownerId, aliases: [] });
      const edgeId = `ownership:${a.ownerId}:${a.id}`;
      this.putEdge({ id: edgeId, from: a.ownerId, predicate: a.scope === 'corporate-fleet' || a.scope === 'institutional-fleet' ? 'OPERATES' : 'OWNS', to: a.id, label: `${a.ownerName ?? a.ownerId} -> ${a.name}`, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
      this.putFact({ id: edgeId, subjectId: a.ownerId, predicate: a.scope === 'corporate-fleet' || a.scope === 'institutional-fleet' ? 'OPERATES' : 'OWNS', objectId: a.id, objectLabel: a.name, text: `${a.ownerName ?? a.ownerId} ${a.scope === 'corporate-fleet' || a.scope === 'institutional-fleet' ? 'operates' : 'owns'} ${a.name}. ${a.evidence.join(' ')}`, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
      this.putFact({ id: assetOwnershipFactId(a.id), subjectId: a.id, predicate: 'ASSET_OWNER', objectId: a.ownerId, objectLabel: a.ownerName ?? 'unknown', text: `${a.name} owner ${a.ownerName ?? 'unknown'}; scope ${a.scope}.`, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
    }
    if (a.locationId || a.locationName) {
      const locationId = a.locationId ?? `location:${norm(a.locationName ?? '').replace(/\s+/g, '-')}`;
      this.putNode({ id: locationId, type: 'location', label: a.locationName ?? locationId, aliases: [] });
      const edgeId = `located:${a.id}:${locationId}`;
      this.putEdge({ id: edgeId, from: a.id, predicate: 'LOCATED_IN', to: locationId, label: a.locationName, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
      this.putFact({ id: edgeId, subjectId: a.id, predicate: 'LOCATED_IN', objectId: locationId, objectLabel: a.locationName ?? locationId, text: `${a.name} located in ${a.locationName ?? locationId}. ${a.evidence.join(' ')}`, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
      this.putFact({ id: assetLocationFactId(a.id), subjectId: a.id, predicate: 'ASSET_LOCATION', objectId: locationId, objectLabel: a.locationName ?? locationId, text: `${a.name} location ${a.locationName ?? locationId}.`, source: a.evidence[0], confidence: a.confidence, visibility: 'private' });
    }
    this.putFact({
      id: assetFactId(a.id), subjectId: a.id, predicate: 'ASSET_DETAILS', objectLabel: a.name,
      text: [a.name, a.category, ...a.descriptors].filter(Boolean).join('. '),
      source: a.evidence[0], confidence: a.confidence, visibility: 'private',
    });
  }

  private findCharacterByName(name: string): GraphNode | undefined {
    const q = norm(name);
    if (!q) return undefined;
    return [...this.nodes.values()].find(n => n.type === 'character' && [n.label, ...n.aliases].some(x => norm(x) === q || norm(x).includes(q) || q.includes(norm(x))));
  }

  getNode(id: string): GraphNode | undefined { return this.nodes.get(id); }
  getFact(id: string): KnowledgeFact | undefined { return this.facts.get(id); }
  getEvent(id: string): KnowledgeEvent | undefined { return this.events.get(id); }
  allNodes(): GraphNode[] { return [...this.nodes.values()]; }
  allEdges(): GraphEdge[] { return [...this.edges.values()]; }
  allFacts(): KnowledgeFact[] { return [...this.facts.values()]; }

  registerEvent(input: KnowledgeEventInput): KnowledgeEvent {
    if (this.events.has(input.id)) {
      throw new Error(`Event already exists: ${input.id}. Call rollbackEvent() before replacing an edited/rewound event.`);
    }
    const event: KnowledgeEvent = {
      ...input,
      visibility: input.visibility ?? 'private',
      facts: input.facts ?? [],
      participantIds: uniq(input.participantIds ?? []),
      witnessedBy: uniq(input.witnessedBy ?? []),
      toldTo: uniq(input.toldTo ?? []),
      sourceChunkIds: uniq(input.sourceChunkIds ?? []),
      factIds: uniq(input.factIds ?? []),
    };
    const declaredFactIds = new Set([...this.facts.keys(), ...event.facts.map(f => f.id)]);
    for (const factId of event.factIds ?? []) {
      if (!declaredFactIds.has(factId)) throw new Error(`Unknown event fact: ${factId}`);
    }
    this.events.set(event.id, event);
    this.putNode({ id: `event:${event.id}`, type: 'event', label: event.title, aliases: [], source: event.source });
    for (const fact of event.facts) this.putFact(fact);
    for (const characterId of event.witnessedBy ?? []) this.recordWitness(event.id, characterId);
    for (const characterId of event.toldTo ?? []) this.recordTelling('unknown', characterId, event.id);
    if (event.visibility === 'public') this.markEventPublic(event.id);
    return event;
  }

  /**
   * Register one spoken message and exactly who heard it. This is the preferred
   * app hook for dialogue: don't pass every scene participant as `heardBy`.
   */
  recordUtterance(input: KnowledgeUtteranceInput): KnowledgeEvent {
    if (!this.nodes.has(input.speakerId) || this.nodes.get(input.speakerId)?.type !== 'character') {
      throw new Error(`Unknown utterance speaker: ${input.speakerId}. Register the character first.`);
    }
    const heardBy = uniq(input.heardBy);
    for (const characterId of heardBy) {
      if (this.nodes.get(characterId)?.type !== 'character') {
        throw new Error(`Unknown listener: ${characterId}. Register the character before recording the utterance.`);
      }
    }
    const factIds = uniq(input.factIds ?? []);
    for (const factId of factIds) {
      if (!this.facts.has(factId) && !(input.facts ?? []).some(fact => fact.id === factId)) {
        throw new Error(`Unknown utterance fact: ${factId}`);
      }
    }
    for (const characterId of input.identifiedSpeakerTo ?? []) {
      if (this.nodes.get(characterId)?.type !== 'character') {
        throw new Error(`Unknown character asked to recognize speaker: ${characterId}`);
      }
    }
    const event = this.registerEvent({
      id: input.id,
      title: `Utterance by ${this.nodes.get(input.speakerId)!.label}`,
      summary: input.text,
      time: input.time,
      place: input.place,
      participantIds: uniq([input.speakerId, ...heardBy, ...(input.participantIds ?? [])]),
      facts: input.facts ?? [],
      factIds,
      visibility: input.visibility ?? 'private',
      sourceChunkIds: input.sourceChunkIds,
    });
    // Heard content is explicit for the speaker and listeners only. Other
    // people in the same scene receive no grant unless they are in heardBy.
    for (const characterId of [input.speakerId, ...heardBy]) {
      this.grant({ characterId, knowledgeId: `event:${event.id}`, basis: 'heard', sourceEventId: event.id, evidence: `Heard utterance ${event.id}.` });
      for (const factId of factIds) {
        this.grant({ characterId, knowledgeId: factId, basis: 'heard', sourceEventId: event.id, evidence: `Heard fact ${factId} in utterance ${event.id}.` });
      }
    }
    for (const characterId of input.identifiedSpeakerTo ?? []) {
      this.grantCharacterIdentity(characterId, input.speakerId, 'witnessed', `Recognized speaker in utterance ${event.id}.`, event.id);
    }
    return event;
  }

  /** Register a nonverbal observation without granting every scene participant knowledge. */
  recordObservation(input: KnowledgeObservationInput): KnowledgeEvent {
    if (!this.nodes.has(input.observerId) || this.nodes.get(input.observerId)?.type !== 'character') {
      throw new Error(`Unknown observer: ${input.observerId}. Register the character first.`);
    }
    for (const factId of input.factIds ?? []) {
      if (!this.facts.has(factId) && !(input.facts ?? []).some(fact => fact.id === factId)) {
        throw new Error(`Unknown observation fact: ${factId}`);
      }
    }
    const event = this.registerEvent({
      id: input.id,
      title: input.title,
      summary: input.summary,
      time: input.time,
      place: input.place,
      participantIds: uniq([input.observerId, ...(input.participantIds ?? [])]),
      witnessedBy: [input.observerId],
      facts: input.facts ?? [],
      factIds: uniq(input.factIds ?? []),
      sourceChunkIds: input.sourceChunkIds,
    });
    this.recordWitness(event.id, input.observerId, uniq(input.factIds ?? []));
    return event;
  }

  /** Remove grants of one fact/event from a character, optionally for one source turn only. */
  revokeKnowledge(characterId: string, knowledgeId: string, sourceEventId?: string): number {
    let removed = 0;
    for (const [key, grant] of this.grants) {
      if (grant.characterId === characterId && grant.knowledgeId === knowledgeId &&
          (sourceEventId === undefined || grant.sourceEventId === sourceEventId)) {
        this.grants.delete(key);
        removed++;
      }
    }
    if (removed) {
      const stillGranted = [...this.grants.values()].some(g => g.characterId === characterId && g.knowledgeId === knowledgeId);
      if (!stillGranted) this.grantedByCharacter.get(characterId)?.delete(knowledgeId);
    }
    return removed;
  }

  /**
   * Roll back an event and grants caused by that event. Other independent grants
   * of the same fact remain valid. The caller should also remove source chunks.
   */
  rollbackEvent(eventId: string): boolean {
    const event = this.events.get(eventId);
    if (!event) return false;
    const affectedCharacters = new Set<string>();
    for (const [key, grant] of this.grants) {
      if (grant.sourceEventId === eventId || grant.knowledgeId === `event:${eventId}`) {
        this.grants.delete(key);
        affectedCharacters.add(grant.characterId);
      }
    }
    for (const characterId of affectedCharacters) {
      const remaining = new Set([...this.grants.values()].filter(g => g.characterId === characterId).map(g => g.knowledgeId));
      if (remaining.size) this.grantedByCharacter.set(characterId, remaining);
      else this.grantedByCharacter.delete(characterId);
    }
    this.events.delete(eventId);
    this.nodes.delete(`event:${eventId}`);
    for (const fact of event.facts) {
      const stillReferenced = [...this.events.values()].some(other =>
        other.facts.some(existing => existing.id === fact.id) || other.factIds?.includes(fact.id),
      );
      if (!stillReferenced) this.facts.delete(fact.id);
    }
    return true;
  }

  recordReport(input: { id:string; reporterId:string; recipientId:string; knowledgeId:string; evidence:string; time?:string|number; place?:string; confidence?:number }): KnowledgeEvent {
    const reportTime=this.parseStoryTimestamp(input.time);
    if (input.time !== undefined && reportTime === undefined) throw new Error('A report requires a parseable fictional story timestamp when time is supplied.');
    const reporterKnows = reportTime === undefined ? this.knows(input.reporterId,input.knowledgeId) : this.knows(input.reporterId,input.knowledgeId,reportTime);
    if (!reporterKnows) throw new Error('A report source cannot transmit information the reporter did not know at the time of the report.');
    const sourceItem=this.events.get(input.knowledgeId.startsWith('event:') ? input.knowledgeId.slice(6) : input.knowledgeId);
    const fact=this.facts.get(input.knowledgeId);
    const title=sourceItem?.title ?? fact?.predicate ?? 'Reported information';
    const report=this.registerEvent({ id:input.id,title:'Report about '+title,summary:input.evidence,time:input.time,place:input.place,participantIds:[input.reporterId,input.recipientId],visibility:'private',source:'report:'+input.reporterId });
    this.grant({characterId:input.recipientId,knowledgeId:input.knowledgeId,basis:'reported',fromCharacterId:input.reporterId,evidence:input.evidence,confidence:input.confidence,sourceEventId:report.id,epistemicStatus:'reported',basedOnKnowledgeIds:[input.knowledgeId]});
    this.grant({characterId:input.recipientId,knowledgeId:'event:'+report.id,basis:'reported',fromCharacterId:input.reporterId,evidence:input.evidence,confidence:input.confidence,sourceEventId:report.id,epistemicStatus:'reported',basedOnKnowledgeIds:[input.knowledgeId]});
    return report;
  }

  recordRumor(input: { id:string; recipientId:string; claim:string; sourceCharacterId?:string; evidence?:string; confidence?:number; time?:string|number; place?:string }): KnowledgeEvent {
    if (!input.claim.trim()) throw new Error('A rumor requires explicit claim text.');
    const event=this.registerEvent({id:input.id,title:'Rumor',summary:input.claim,time:input.time,place:input.place,participantIds:input.sourceCharacterId ? [input.sourceCharacterId,input.recipientId] : [input.recipientId],visibility:'private',source:input.evidence ?? 'unverified-rumor'});
    this.grant({characterId:input.recipientId,knowledgeId:'event:'+event.id,basis:'rumor',fromCharacterId:input.sourceCharacterId,evidence:input.evidence ?? 'Origin not established.',confidence:input.confidence ?? 0.25,sourceEventId:event.id,epistemicStatus:'rumor'});
    return event;
  }

  recordInference(input: { id:string; characterId:string; claim:string; basedOnKnowledgeIds:string[]; evidence:string; confidence?:number; time?:string|number; place?:string }): KnowledgeEvent {
    const inferenceTime=this.parseStoryTimestamp(input.time);
    if (input.time !== undefined && inferenceTime === undefined) throw new Error('An inference requires a parseable fictional story timestamp when time is supplied.');
    const knowsEvidence = (id:string) => inferenceTime === undefined ? this.knows(input.characterId,id) : this.knows(input.characterId,id,inferenceTime);
    if (!input.basedOnKnowledgeIds.length || input.basedOnKnowledgeIds.some(id=>!knowsEvidence(id))) throw new Error('An inference may use only evidence already known to that character at the time of the inference.');
    const event=this.registerEvent({id:input.id,title:'Character inference',summary:input.claim,time:input.time,place:input.place,participantIds:[input.characterId],visibility:'private',source:input.evidence});
    this.grant({characterId:input.characterId,knowledgeId:'event:'+event.id,basis:'inferred',evidence:input.evidence,confidence:input.confidence ?? 0.5,sourceEventId:event.id,epistemicStatus:'inference',basedOnKnowledgeIds:input.basedOnKnowledgeIds});
    return event;
  }

  renderKnowledgeForCharacter(characterId:string, asOf?:number): string {
    const grants=[...this.grants.values()].filter(grant=>grant.characterId===characterId && (asOf===undefined || this.grantValidAt(grant,asOf))).sort((a,b)=>a.grantedAt-b.grantedAt);
    if (!grants.length) return 'NPC KNOWLEDGE LEDGER ('+characterId+'): No explicit knowledge grants are recorded. Do not assume access to private events, rumors, or off-screen information.';
    const lines=['NPC KNOWLEDGE LEDGER ('+characterId+'):'];
    for (const grant of grants) {
      const id=grant.knowledgeId.startsWith('event:') ? grant.knowledgeId.slice(6) : grant.knowledgeId;
      const event=this.events.get(id), fact=this.facts.get(id);
      const claim=event?.summary ?? fact?.text ?? event?.title ?? fact?.objectLabel ?? grant.knowledgeId;
      lines.push('- ['+(grant.epistemicStatus ?? 'confirmed')+'; basis='+grant.basis+'; from='+(grant.fromCharacterId ?? 'not-attributed')+'; confidence='+(grant.confidence ?? 1)+'] '+claim+' [evidence='+(grant.evidence ?? 'not supplied')+']');
    }
    lines.push('RULE: Witnessed/observed information may be treated as directly perceived only within the stated scope. Reported/told/heard/read information is attributed testimony or source content, not automatically verified truth. Rumors remain unverified claims. Inferences are the character’s own conclusions, not objective facts. Never transfer one character’s knowledge to another.');
    return lines.join('\n');
  }

  /** Explicitly record direct witnessing. Participation alone does not grant knowledge. */
  recordWitness(eventId: string, characterId: string, factIds: string[] = []): void {
    if (!this.events.has(eventId)) throw new Error(`Unknown event: ${eventId}`);
    for (const factId of factIds) if (!this.facts.has(factId)) throw new Error(`Unknown fact: ${factId}`);
    this.grant({ characterId, knowledgeId: `event:${eventId}`, basis: 'witnessed', sourceEventId: eventId, evidence: `Direct witness of event ${eventId}.` });
    for (const factId of factIds) {
      this.grant({ characterId, knowledgeId: factId, basis: 'witnessed', sourceEventId: eventId, evidence: `Observed fact ${factId} during event ${eventId}.` });
    }
  }

  /** Explicitly record that one character told another about an event. */
  recordTelling(fromCharacterId: string, toCharacterId: string, eventId: string, factIds: string[] = [], evidence?: string, viaEventId?: string): void {
    if (!this.events.has(eventId)) throw new Error(`Unknown event: ${eventId}`);
    if (viaEventId && !this.events.has(viaEventId)) throw new Error(`Unknown telling event: ${viaEventId}`);
    const tellingEvent=viaEventId ? this.events.get(viaEventId) : undefined;
    const tellingTime=tellingEvent ? this.parseStoryTimestamp(tellingEvent.time) : undefined;
    if (viaEventId && tellingTime === undefined) throw new Error('A telling event must carry a parseable fictional story timestamp.');
    const knowsEventAtTelling = (id:string) => tellingTime === undefined ? this.knowsEvent(fromCharacterId,id) : this.knowsEvent(fromCharacterId,id,tellingTime);
    const knowsFactAtTelling = (id:string) => tellingTime === undefined ? this.knows(fromCharacterId,id) : this.knows(fromCharacterId,id,tellingTime);
    if (fromCharacterId !== 'unknown' && !knowsEventAtTelling(eventId)) throw new Error(`${fromCharacterId} cannot tell ${toCharacterId} about ${eventId}: source character did not know that event at the time of the telling.`);
    for (const factId of factIds) {
      if (!this.facts.has(factId)) throw new Error(`Unknown fact: ${factId}`);
      if (fromCharacterId !== 'unknown' && !knowsFactAtTelling(factId)) throw new Error(`${fromCharacterId} cannot tell ${toCharacterId} about fact ${factId}: source character did not know it at the time of the telling.`);
    }
    this.grant({ characterId: toCharacterId, knowledgeId: `event:${eventId}`, basis: 'told', fromCharacterId, sourceEventId: viaEventId ?? eventId, evidence: evidence ?? `${fromCharacterId} told ${toCharacterId} about ${eventId}.` });
    for (const factId of factIds) {
      this.grant({ characterId: toCharacterId, knowledgeId: factId, basis: 'told', fromCharacterId, sourceEventId: viaEventId ?? eventId, evidence });
    }
  }

  recordReading(characterId: string, knowledgeId: string, evidence?: string, viaEventId?: string): void {
    if (!this.events.has(knowledgeId) && !this.facts.has(knowledgeId)) throw new Error(`Unknown knowledge item: ${knowledgeId}`);
    if (viaEventId && !this.events.has(viaEventId)) throw new Error(`Unknown reading event: ${viaEventId}`);
    const sourceEventId = viaEventId ?? (this.events.has(knowledgeId) ? knowledgeId : undefined);
    this.grant({ characterId, knowledgeId: this.events.has(knowledgeId) ? `event:${knowledgeId}` : knowledgeId, basis: 'read', sourceEventId, evidence });
  }

  grantEventKnowledge(characterId: string, eventId: string, basis: 'told' | 'read' | 'manual' = 'manual', evidence?: string): void {
    if (!this.events.has(eventId)) throw new Error(`Unknown event: ${eventId}`);
    this.grant({ characterId, knowledgeId: `event:${eventId}`, basis, sourceEventId: eventId, evidence });
  }

  grantFact(characterId: string, factId: string, basis: 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    if (!this.facts.has(factId)) throw new Error(`Unknown fact: ${factId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
  }

  grantCharacterIdentity(characterId: string, targetCharacterId: string, basis: KnowledgeGrantInput['basis'] = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = identityFactId(targetCharacterId);
    if (!this.facts.has(factId)) throw new Error(`Unknown character identity: ${targetCharacterId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
  }

  grantCharacterProfile(characterId: string, targetCharacterId: string, basis: 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = profileFactId(targetCharacterId);
    if (!this.facts.has(factId)) throw new Error(`Unknown character profile: ${targetCharacterId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
    this.grantCharacterIdentity(characterId, targetCharacterId, basis, evidence, sourceEventId);
  }

  grantCharacterFieldKnowledge(characterId: string, targetCharacterId: string, field: 'age' | 'role' | 'relationships' | 'facts', basis: 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = characterFieldFactId(targetCharacterId, field);
    if (!this.facts.has(factId)) throw new Error(`Unknown character field: ${targetCharacterId}.${field}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
    this.grantCharacterIdentity(characterId, targetCharacterId, basis, evidence, sourceEventId);
  }

  canKnowCharacterField(characterId: string, targetCharacterId: string, field: 'age' | 'role' | 'relationships' | 'facts'): boolean {
    if (characterId === targetCharacterId || this.canKnowCharacterProfile(characterId, targetCharacterId)) return true;
    return this.knows(characterId, characterFieldFactId(targetCharacterId, field));
  }

  grantAssetKnowledge(characterId: string, assetId: string, basis: 'witnessed' | 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = assetFactId(assetId);
    if (!this.facts.has(factId)) throw new Error(`Unknown asset: ${assetId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
  }

  grantAssetOwnershipKnowledge(characterId: string, assetId: string, basis: 'witnessed' | 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = assetOwnershipFactId(assetId);
    if (!this.facts.has(factId)) throw new Error(`Unknown asset ownership fact: ${assetId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
    this.grantAssetKnowledge(characterId, assetId, basis, evidence, sourceEventId);
  }

  grantAssetLocationKnowledge(characterId: string, assetId: string, basis: 'witnessed' | 'told' | 'read' | 'manual' = 'manual', evidence?: string, sourceEventId?: string): void {
    const factId = assetLocationFactId(assetId);
    if (!this.facts.has(factId)) throw new Error(`Unknown asset location fact: ${assetId}`);
    if (sourceEventId && !this.events.has(sourceEventId)) throw new Error(`Unknown grant source event: ${sourceEventId}`);
    this.grant({ characterId, knowledgeId: factId, basis, evidence, sourceEventId });
    this.grantAssetKnowledge(characterId, assetId, basis, evidence, sourceEventId);
  }

  markEventPublic(eventId: string): void {
    const event = this.events.get(eventId);
    if (!event) throw new Error(`Unknown event: ${eventId}`);
    event.visibility = 'public';
  }

  markFactPublic(factId: string): void {
    const fact = this.facts.get(factId);
    if (!fact) throw new Error(`Unknown fact: ${factId}`);
    fact.visibility = 'public';
  }

  knows(characterId: string, knowledgeId: string, asOf?: number): boolean {
    if (knowledgeId.startsWith('event:')) {
      const event = this.events.get(knowledgeId.slice(6));
      if (event?.visibility === 'public') return this.publicEventValidAt(event,asOf);
    }
    const fact = this.facts.get(knowledgeId);
    if (fact?.visibility === 'public') return true;
    if (asOf === undefined) return this.grantedByCharacter.get(characterId)?.has(knowledgeId) ?? false;
    return [...this.grants.values()].some(grant => grant.characterId === characterId && grant.knowledgeId === knowledgeId && this.grantValidAt(grant,asOf));
  }

  knowsEvent(characterId: string, eventId: string, asOf?: number): boolean {
    const event = this.events.get(eventId);
    if (event?.visibility === 'public') return this.publicEventValidAt(event,asOf);
    return this.knows(characterId, 'event:' + eventId, asOf);
  }

  private parseStoryTimestamp(value: string | number | undefined): number | undefined {
    if (value === undefined) return undefined;
    const timestamp=typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : undefined;
  }

  private publicEventValidAt(event: KnowledgeEvent, asOf?:number): boolean {
    if (asOf === undefined || event.time === undefined) return true;
    const timestamp=this.parseStoryTimestamp(event.time);
    return timestamp !== undefined && timestamp <= asOf;
  }

  private grantValidAt(grant: KnowledgeGrant, asOf: number): boolean {
    // Legacy metadata or grants with no source event cannot prove when a private
    // character learned something. Keep them available for current retrieval,
    // but fail closed for historical/time-scoped retrieval.
    if (!grant.sourceEventId) return grant.basis === 'manual' || grant.basis === 'public'; // Only explicitly manual/public timeless grants survive a historical query without a source event.
    const event=this.events.get(grant.sourceEventId);
    if (!event) return false;
    const timestamp=this.parseStoryTimestamp(event.time);
    return timestamp !== undefined && timestamp <= asOf;
  }

  canKnowCharacterIdentity(characterId: string, targetCharacterId: string, recognizedCharacterIds: Iterable<string> = []): boolean {
    // Physical visibility is not identity knowledge. The caller must separately
    // assert that the POV character recognized or was introduced to this person.
    if (characterId === targetCharacterId || new Set(recognizedCharacterIds).has(targetCharacterId)) return true;
    return this.knows(characterId, identityFactId(targetCharacterId)) || this.knows(characterId, profileFactId(targetCharacterId));
  }

  canKnowCharacterProfile(characterId: string, targetCharacterId: string): boolean {
    if (characterId === targetCharacterId) return true;
    return this.knows(characterId, profileFactId(targetCharacterId));
  }

  recordIntroduction(observerCharacterId: string, introducedCharacterId: string, evidence?: string, viaEventId?: string): void {
    const factId = identityFactId(introducedCharacterId);
    if (!this.facts.has(factId)) throw new Error(`Unknown character identity: ${introducedCharacterId}`);
    if (viaEventId && !this.events.has(viaEventId)) throw new Error(`Unknown introduction event: ${viaEventId}`);
    this.grant({ characterId: observerCharacterId, knowledgeId: factId, basis: 'manual', evidence: evidence ?? 'Explicit character introduction.', sourceEventId: viaEventId });
  }

  canKnowAsset(characterId: string, asset: AssetRecord): boolean {
    if (asset.ownerId === characterId) return true;
    return this.knows(characterId, assetFactId(asset.id));
  }

  canKnowAssetOwnership(characterId: string, asset: AssetRecord): boolean {
    if (asset.ownerId === characterId) return true;
    return this.knows(characterId, assetOwnershipFactId(asset.id));
  }

  canKnowAssetLocation(characterId: string, asset: AssetRecord): boolean {
    return this.knows(characterId, assetLocationFactId(asset.id));
  }

  canAccessChunk(characterId: string, chunk: Pick<Chunk, 'knowledge'> | { knowledge?: ChunkKnowledgeMetadata }, asOf?:number): boolean {
    const meta = chunk.knowledge;
    if (!meta || meta.visibility === 'narrator-only') return false;
    // Fine-grained fact grants take precedence over broader event visibility.
    if (meta.factIds?.length) return meta.factIds.every(id => this.knows(characterId, id, asOf));
    if (asOf !== undefined) {
      // Historical access requires an event/fact with a usable fictional time.
      // Legacy knownBy/witnessedBy/toldTo arrays alone carry no time provenance.
      if (meta.eventId) return this.knowsEvent(characterId,meta.eventId,asOf);
      return meta.visibility === 'public';
    }
    if (meta.visibility === 'public') return true;
    if (meta.knownBy?.includes(characterId) || meta.witnessedBy?.includes(characterId) || meta.toldTo?.includes(characterId)) return true;
    if (meta.eventId) return this.knowsEvent(characterId, meta.eventId);
    return false;
  }

  /** All listed speakers must know a memory before it enters their shared prompt. */
  canAccessChunkForAll(characterIds: string[], chunk: Pick<Chunk, 'knowledge'> | { knowledge?: ChunkKnowledgeMetadata }, asOf?:number): boolean {
    return characterIds.length > 0 && characterIds.every(id => this.canAccessChunk(id, chunk, asOf));
  }

  explainKnowledge(characterId: string, knowledgeId: string): KnowledgeGrant[] {
    return [...this.grants.values()].filter(g => g.characterId === characterId && g.knowledgeId === knowledgeId);
  }

  /** Deterministic graph expansion: query-matched entities bring in their direct neighbors. */
  expandQuery(query: string, maxTerms = 12): { terms: string[]; matchedNodeIds: string[]; reasons: string[] } {
    const q = norm(query);
    if (!q) return { terms: [], matchedNodeIds: [], reasons: [] };
    const matched = [...this.nodes.values()].filter(n => [n.label, ...n.aliases].some(label => {
      const l = norm(label);
      return l.length >= 2 && (q.includes(l) || l.split(' ').some(t => t.length >= 4 && new RegExp(`(?:^| )${t}(?: |$)`).test(q)));
    }));
    const terms: string[] = [];
    const reasons: string[] = [];
    const matchedIds = new Set(matched.map(n => n.id));
    for (const edge of this.edges.values()) {
      let other: string | undefined;
      if (matchedIds.has(edge.from)) other = edge.to;
      else if (matchedIds.has(edge.to)) other = edge.from;
      if (!other) continue;
      const neighbor = this.nodes.get(other);
      if (neighbor) {
        terms.push(neighbor.label, ...neighbor.aliases);
        reasons.push(`${edge.predicate}: ${edge.label ?? neighbor.label}`);
      }
    }
    return { terms: uniq(terms.filter(Boolean)).slice(0, maxTerms), matchedNodeIds: [...matchedIds], reasons: uniq(reasons).slice(0, 12) };
  }

  searchGraph(query: string, limit = 20): GraphSearchHit[] {
    const qTokens = new Set(tokenize(query).map(norm).filter(x => x.length > 1));
    if (!qTokens.size) return [];
    const hits: GraphSearchHit[] = [];
    const add = (id: string, kind: GraphSearchHit['kind'], label: string, text: string, reason: string[]) => {
      const tokens = tokenize(text).map(norm).filter(x => x.length > 1);
      const overlap = tokens.filter(t => qTokens.has(t)).length;
      if (!overlap) return;
      const score = overlap / Math.max(1, Math.min(qTokens.size, new Set(tokens).size));
      hits.push({ id, kind, label, score, reason });
    };
    for (const n of this.nodes.values()) add(n.id, n.type === 'character' ? 'character' : n.type === 'asset' ? 'asset' : 'fact', n.label, `${n.label} ${n.aliases.join(' ')}`, ['graph node match']);
    for (const f of this.facts.values()) add(f.id, 'fact', f.objectLabel, f.text, [`relation/fact: ${f.predicate}`]);
    for (const e of this.events.values()) add(e.id, 'event', e.title, `${e.title} ${e.summary ?? ''} ${e.place ?? ''}`, ['event title/summary match']);
    return hits.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label)).slice(0, limit);
  }

  toJSON(): KnowledgeGraphSnapshot {
    return {
      version: 2,
      nodes: [...this.nodes.values()],
      edges: [...this.edges.values()],
      facts: [...this.facts.values()],
      events: [...this.events.values()],
      grants: [...this.grants.values()],
      characterProfiles: [...this.characterProfiles.values()],
      assetRecords: [...this.assetRecords.values()],
    };
  }

  static fromJSON(snapshot: KnowledgeGraphSnapshot | LegacyKnowledgeGraphSnapshot): RoleplayKnowledgeGraph {
    if (snapshot.version !== 1 && snapshot.version !== 2) throw new Error(`Unsupported knowledge graph version: ${(snapshot as any).version}`);
    const graph = new RoleplayKnowledgeGraph();
    for (const n of snapshot.nodes) graph.nodes.set(n.id, n);
    for (const c of snapshot.characterProfiles ?? []) graph.characterProfiles.set(c.id, c);
    for (const a of snapshot.assetRecords ?? []) graph.assetRecords.set(a.id, a);
    for (const e of snapshot.edges) graph.edges.set(e.id, e);
    for (const f of snapshot.facts) graph.facts.set(f.id, f);
    for (const e of snapshot.events) graph.events.set(e.id, e);
    for (const g of snapshot.grants) {
      graph.grants.set(`${g.characterId}|${g.knowledgeId}|${g.basis}|${g.fromCharacterId ?? ''}|${g.sourceEventId ?? ''}`, g);
      let set = graph.grantedByCharacter.get(g.characterId);
      if (!set) graph.grantedByCharacter.set(g.characterId, (set = new Set()));
      set.add(g.knowledgeId);
    }
    graph.nextGrant = snapshot.grants.reduce((next, grant) => Math.max(next, grant.grantedAt + 1), 1);
    return graph;
  }
}

export function buildKnowledgeGraph(catalog: LorebookCatalog): RoleplayKnowledgeGraph {
  return RoleplayKnowledgeGraph.fromCatalog(catalog);
}

export function profileKnowledgeId(characterId: string): string { return profileFactId(characterId); }
export function assetKnowledgeId(assetId: string): string { return assetFactId(assetId); }
