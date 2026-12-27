/** v4.7 Social relationship graph with temporal lifecycle and explicit provenance. */
export type SocialRelation = 'BIOLOGICAL_PARENT_OF' | 'BIOLOGICAL_CHILD_OF' | 'BIOLOGICAL_SIBLING_OF' | 'OLDER_SIBLING_OF' | 'YOUNGER_SIBLING_OF' | 'ADOPTIVE_PARENT_OF' | 'SPOUSE_OF' | 'PARENT_IN_LAW_OF' | 'CHILD_IN_LAW_OF' | 'FRIEND_OF' | 'COLLEAGUE_OF' | 'REPORTS_TO' | 'TRUSTED_AIDE_OF' | 'WORKS_AS' | 'NOT_BIOLOGICAL_SIBLING_OF';
export type AddressCategory = 'honorific' | 'kinship-word-used-as-address' | 'unknown';
export type SocialEdgeStatus = 'active' | 'ended' | 'disputed';
export interface SocialEdge {
  id: string; from: string; relation: SocialRelation; to: string; source: string; confidence: number; note?: string;
  status?: SocialEdgeStatus; validFrom?: number; validTo?: number; recordedAt?: number; reviewStatus?: 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'archived';
}
export interface AddressUse {
  id: string; speakerId: string; targetId: string; term: string; category: AddressCategory; context?: string; source: string; impliesKinship: false;
}
export interface SocialRelationEvent {
  id: string; kind: 'created' | 'ended' | 'reviewed'; timestamp: number; source: string; edgeId: string; before?: SocialEdge; after: SocialEdge;
}
export interface LegacySocialGraphSnapshot { version: 1; edges: SocialEdge[]; addressUses: AddressUse[]; }
export interface SocialGraphSnapshot { version: 2; edges: SocialEdge[]; addressUses: AddressUse[]; events: SocialRelationEvent[]; }

const normalize = (value: string): string => value.normalize('NFKC').trim().toLocaleLowerCase('id');
const stableEdgeId = (from: string, relation: SocialRelation, to: string): string => `${relation}:${from}:${to}`;
const cloneEdge = (edge: SocialEdge): SocialEdge => ({ ...edge });
const cloneEvent = (event: SocialRelationEvent): SocialRelationEvent => ({ ...event, before:event.before ? cloneEdge(event.before) : undefined, after:cloneEdge(event.after) });

export function classifyAddressTerm(term: string): AddressCategory {
  const value = normalize(term);
  const first = value.split(/\\s+/u)[0] ?? '';
  if (['mas', 'mbak', 'mba', 'kak', 'abang', 'bang', 'dek', 'adik', 'pak', 'bu', 'bapak', 'ibu', 'om', 'oom', 'tante', 'ustaz', 'ustadz'].includes(first)) return 'kinship-word-used-as-address';
  if (first.length > 0) return 'honorific';
  return 'unknown';
}

export class SocialRelationshipGraph {
  private edges = new Map<string, SocialEdge>();
  private addressUses = new Map<string, AddressUse>();
  private events = new Map<string, SocialRelationEvent>();

  addRelation(input: Omit<SocialEdge, 'id' | 'confidence'> & { id?: string; confidence?: number }): SocialEdge {
    if (!input.from || !input.to || input.from === input.to) throw new Error('A social relation requires two distinct entity IDs.');
    if (!input.source.trim()) throw new Error('A social relation requires source provenance.');
    const baseId = input.id ?? stableEdgeId(input.from, input.relation, input.to);
    const existing = this.edges.get(baseId);
    if (existing && (existing.status ?? 'active') === 'active') return cloneEdge(existing);
    let id = baseId;
    let suffix = 2;
    while (this.edges.has(id)) id = `${baseId}#${suffix++}`;
    const edge: SocialEdge = { ...input, id, confidence: input.confidence ?? 1, status:'active', reviewStatus:input.reviewStatus ?? 'accepted', recordedAt:input.recordedAt ?? Date.now() };
    if (edge.confidence < 0 || edge.confidence > 1) throw new Error('Social relation confidence must be between zero and one.');
    if (edge.validFrom !== undefined && !Number.isFinite(edge.validFrom)) throw new Error('validFrom must be a finite story timestamp.');
    this.edges.set(edge.id, edge);
    this.recordEvent({ id:`social-event:create:${edge.id}`, kind:'created', timestamp:edge.recordedAt!, source:edge.source, edgeId:edge.id, after:edge });
    return cloneEdge(edge);
  }

  endRelation(edgeId: string, effectiveAt: number, source: string): SocialEdge {
    if (!Number.isFinite(effectiveAt) || !source.trim()) throw new Error('Ending a relation requires a valid story timestamp and source.');
    const old = this.edges.get(edgeId);
    if (!old) throw new Error(`Unknown social relation: ${edgeId}`);
    if ((old.status ?? 'active') !== 'active') throw new Error(`Social relation is not active: ${edgeId}`);
    const ended: SocialEdge = { ...old, status:'ended', validTo:effectiveAt, recordedAt:Date.now(), note:old.note };
    this.edges.set(edgeId, ended);
    this.recordEvent({ id:`social-event:end:${edgeId}:${effectiveAt}`, kind:'ended', timestamp:ended.recordedAt!, source, edgeId, before:old, after:ended });
    return cloneEdge(ended);
  }

  reviewRelation(edgeId: string, reviewStatus: NonNullable<SocialEdge['reviewStatus']>, source: string): SocialEdge {
    const old=this.edges.get(edgeId);
    if (!old) throw new Error(`Unknown social relation: ${edgeId}`);
    if (!source.trim()) throw new Error('Relationship review requires source provenance.');
    const next: SocialEdge = { ...old, reviewStatus, status:reviewStatus === 'disputed' ? 'disputed' : old.status ?? 'active', recordedAt:Date.now() };
    this.edges.set(edgeId,next);
    this.recordEvent({ id:`social-event:review:${edgeId}:${Date.now()}`, kind:'reviewed', timestamp:next.recordedAt!, source, edgeId, before:old, after:next });
    return cloneEdge(next);
  }

  recordAddressUse(input: Omit<AddressUse, 'category' | 'impliesKinship'> & { category?: AddressCategory }): AddressUse {
    if (!input.speakerId || !input.targetId || !input.term.trim() || !input.source.trim()) throw new Error('An address use requires speaker, target, term, and source.');
    const address: AddressUse = { ...input, category: input.category ?? classifyAddressTerm(input.term), impliesKinship: false };
    this.addressUses.set(address.id, address);
    return { ...address };
  }

  relations(from: string, to: string, asOf?: number): SocialRelation[] {
    return this.list({ from, to, asOf }).map(edge => edge.relation);
  }

  hasRelation(from: string, relation: SocialRelation, to: string, asOf?: number): boolean {
    return this.list({ from, to, asOf }).some(edge => edge.relation === relation);
  }

  hasBiologicalSiblingRelation(a: string, b: string, asOf?: number): boolean {
    return this.hasRelation(a, 'BIOLOGICAL_SIBLING_OF', b, asOf) || this.hasRelation(b, 'BIOLOGICAL_SIBLING_OF', a, asOf);
  }

  addressUsesBetween(speakerId: string, targetId: string): AddressUse[] {
    return [...this.addressUses.values()].filter(item => item.speakerId === speakerId && item.targetId === targetId).map(item => ({ ...item }));
  }

  list(query: { from?: string; to?: string; asOf?: number; includeCandidates?: boolean; includeDisputed?: boolean; includeEnded?: boolean } = {}): SocialEdge[] {
    return [...this.edges.values()].filter(edge => {
      if (query.from && edge.from !== query.from) return false;
      if (query.to && edge.to !== query.to) return false;
      if ((edge.reviewStatus ?? 'accepted') === 'candidate' && !query.includeCandidates) return false;
      if (['rejected','archived'].includes(edge.reviewStatus ?? 'accepted')) return false;
      if ((edge.reviewStatus === 'disputed' || edge.status === 'disputed') && !query.includeDisputed) return false;
      if ((edge.status ?? 'active') === 'ended' && !query.includeEnded && query.asOf === undefined) return false;
      if (query.asOf !== undefined && (edge.validFrom !== undefined && edge.validFrom > query.asOf || edge.validTo !== undefined && query.asOf >= edge.validTo)) return false;
      if (query.asOf !== undefined && (edge.status ?? 'active') === 'ended' && edge.validTo !== undefined && query.asOf >= edge.validTo) return false;
      if (query.asOf === undefined && (edge.status ?? 'active') !== 'active') return false;
      return true;
    }).sort((a,b)=>(a.validFrom ?? a.recordedAt ?? 0)-(b.validFrom ?? b.recordedAt ?? 0)||a.id.localeCompare(b.id)).map(cloneEdge);
  }

  history(from?: string, to?: string): SocialEdge[] {
    return [...this.edges.values()].filter(edge => (!from || edge.from === from) && (!to || edge.to === to))
      .sort((a,b)=>(a.validFrom ?? a.recordedAt ?? 0)-(b.validFrom ?? b.recordedAt ?? 0)||a.id.localeCompare(b.id)).map(cloneEdge);
  }

  renderForCharacter(characterId: string, asOf?: number): string {
    const directEdges = this.list({ asOf }).filter(edge => edge.from === characterId || edge.to === characterId);
    const connectedIds = new Set<string>([characterId]);
    for (const edge of directEdges) { connectedIds.add(edge.from); connectedIds.add(edge.to); }
    const relevantEdges = this.list({ asOf }).filter(edge => connectedIds.has(edge.from) || connectedIds.has(edge.to));
    const relevantAddresses = [...this.addressUses.values()].filter(item => connectedIds.has(item.speakerId) || connectedIds.has(item.targetId));
    const lines = relevantEdges.map(edge => `- ${edge.from} --${edge.relation}--> ${edge.to} [validFrom=${edge.validFrom ?? 'unspecified'}; source=${edge.source}; confidence=${edge.confidence}]`);
    for (const item of relevantAddresses) lines.push(`- ADDRESS ONLY: ${item.speakerId} calls ${item.targetId} "${item.term}"; this is ${item.category}, NOT evidence of biological or adoptive kinship.`);
    if (!lines.length) return 'SOCIAL RELATIONSHIP CANON: No explicit relationships or address usages are recorded.';
    return ['SOCIAL RELATIONSHIP CANON (explicit, time-valid edges only):', ...lines, 'RULE: Never infer biological sibling, parent, child, or other kinship from "Mas", "Mbak", "Kak", "Bang", "Om", "Tante", or any other form of address alone. Historical relationships are not automatically current.'].join('\\n');
  }

  toJSON(): SocialGraphSnapshot {
    return { version:2, edges:[...this.edges.values()].map(cloneEdge), addressUses:[...this.addressUses.values()].map(item=>({...item})), events:[...this.events.values()].map(cloneEvent) };
  }

  static fromJSON(snapshot: SocialGraphSnapshot | LegacySocialGraphSnapshot): SocialRelationshipGraph {
    if (snapshot.version !== 1 && snapshot.version !== 2) throw new Error(`Unsupported social graph version: ${(snapshot as any).version}`);
    const graph = new SocialRelationshipGraph();
    for (const edge of snapshot.edges) graph.edges.set(edge.id, { ...edge, status:edge.status ?? 'active', reviewStatus:edge.reviewStatus ?? 'accepted' });
    for (const item of snapshot.addressUses) graph.addressUses.set(item.id, { ...item, impliesKinship:false });
    if (snapshot.version === 2) for (const event of snapshot.events ?? []) graph.events.set(event.id, cloneEvent(event));
    return graph;
  }

  private recordEvent(event: SocialRelationEvent): void {
    if (this.events.has(event.id)) throw new Error(`Social relation event already exists: ${event.id}`);
    this.events.set(event.id, cloneEvent(event));
  }
}

export function createDhanuSocialCanon(): SocialRelationshipGraph {
  const graph = new SocialRelationshipGraph();
  graph.addRelation({ from: 'character:dhanu', relation: 'FRIEND_OF', to: 'character:satria-dirgantara', source: 'user-canon:Dhanu and Satria are friends' });
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'COLLEAGUE_OF', to: 'character:dhanu', source: 'user-canon:Satria works in Dhanu company' });
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'WORKS_AS', to: 'role:chief-legal-officer', source: 'user-canon:Satria is CLO' });
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'TRUSTED_AIDE_OF', to: 'character:dhanu', source: 'user-canon:Satria is Dhanu right-hand man' });
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'OLDER_SIBLING_OF', to: 'character:siska', source: 'user-canon:Satria is Siska older brother' });
  graph.addRelation({ from: 'character:siska', relation: 'YOUNGER_SIBLING_OF', to: 'character:satria-dirgantara', source: 'derived:user-canon:Satria is Siska older brother' });
  graph.addRelation({ from: 'character:dhanu', relation: 'FRIEND_OF', to: 'character:siska', source: 'user-canon:Siska is Dhanu college friend' });
  graph.addRelation({ from: 'character:dhanu', relation: 'NOT_BIOLOGICAL_SIBLING_OF', to: 'character:satria-dirgantara', source: 'user-canon:Satria is not Dhanu biological brother' });
  graph.recordAddressUse({ id: 'address:dhanu-to-satria:mas', speakerId: 'character:dhanu', targetId: 'character:satria-dirgantara', term: 'Mas Satria', source: 'user-canon:Dhanu addresses Satria as Mas Satria', context: 'Indonesian respectful/social address; not a statement of kinship.' });
  return graph;
}
