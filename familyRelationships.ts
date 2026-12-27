/** Explicit, directed family relations. Biological/adoptive parentage is never
 * inferred from marriage or household membership. In-law relations are
 * derived only through an explicitly registered spouse and that spouse's parent. */
export type FamilyRelation = 'BIOLOGICAL_PARENT_OF' | 'ADOPTIVE_PARENT_OF' | 'SPOUSE_OF' | 'PARENT_IN_LAW_OF' | 'CHILD_IN_LAW_OF';
export interface FamilyEdge { id: string; from: string; relation: FamilyRelation; to: string; source: string; confidence: number; fromLabel?: string; toLabel?: string; }

export class FamilyRelationshipGraph {
  private edges = new Map<string, FamilyEdge>();
  add(input: Omit<FamilyEdge, 'id' | 'confidence'> & { id?: string; confidence?: number }): FamilyEdge {
    const edge: FamilyEdge = { ...input, id: input.id ?? `${input.relation}:${input.from}:${input.to}`, confidence: input.confidence ?? 1 };
    this.edges.set(edge.id, edge);
    return { ...edge };
  }
  addBiologicalParent(parentId: string, childId: string, source: string, parentLabel?: string, childLabel?: string): void {
    this.add({ from: parentId, relation: 'BIOLOGICAL_PARENT_OF', to: childId, source, fromLabel: parentLabel, toLabel: childLabel });
  }
  addSpouses(a: string, b: string, source: string, aLabel?: string, bLabel?: string): void {
    this.add({ from: a, relation: 'SPOUSE_OF', to: b, source, fromLabel: aLabel, toLabel: bLabel });
    this.add({ from: b, relation: 'SPOUSE_OF', to: a, source, id: `SPOUSE_OF:${b}:${a}`, fromLabel: bLabel, toLabel: aLabel });
  }
  /** Register in-law edges only from explicit spouse + parentage facts. */
  deriveInLaws(): FamilyEdge[] {
    const parents = [...this.edges.values()].filter(e => e.relation === 'BIOLOGICAL_PARENT_OF' || e.relation === 'ADOPTIVE_PARENT_OF');
    const spouses = [...this.edges.values()].filter(e => e.relation === 'SPOUSE_OF');
    const added: FamilyEdge[] = [];
    for (const parent of parents) for (const spouse of spouses) {
      if (spouse.from !== parent.to) continue;
      added.push(this.add({ from: parent.from, relation: 'PARENT_IN_LAW_OF', to: spouse.to, source: `derived:${parent.source};${spouse.source}`, fromLabel: parent.fromLabel, toLabel: spouse.toLabel }));
    }
    return added;
  }
  relations(from: string, to: string): FamilyRelation[] { return [...this.edges.values()].filter(e => e.from === from && e.to === to).map(e => e.relation); }
  has(from: string, relation: FamilyRelation, to: string): boolean { return this.edges.has(`${relation}:${from}:${to}`) || [...this.edges.values()].some(e => e.from === from && e.relation === relation && e.to === to); }
  /** Resolve address terms without conflating biological parents and in-laws. */
  addressRole(speakerId: string, targetId: string): 'parent' | 'parent-in-law' | 'child' | 'child-in-law' | 'spouse' | 'unknown' {
    const rel = this.relations(speakerId, targetId);
    if (rel.includes('BIOLOGICAL_PARENT_OF') || rel.includes('ADOPTIVE_PARENT_OF')) return 'parent';
    if (rel.includes('PARENT_IN_LAW_OF')) return 'parent-in-law';
    if (rel.includes('SPOUSE_OF')) return 'spouse';
    if (this.relations(targetId, speakerId).some(r => r === 'BIOLOGICAL_PARENT_OF' || r === 'ADOPTIVE_PARENT_OF')) return 'child';
    if (this.relations(targetId, speakerId).includes('PARENT_IN_LAW_OF')) return 'child-in-law';
    return 'unknown';
  }
  renderForCharacter(characterId: string): string {
    const lines: string[] = [];
    for (const e of this.edges.values()) {
      if (e.to === characterId && e.relation === 'BIOLOGICAL_PARENT_OF') lines.push(`${e.fromLabel ?? e.from} is the BIOLOGICAL PARENT of ${e.toLabel ?? e.to}. They are NOT an in-law.`);
      if (e.to === characterId && e.relation === 'PARENT_IN_LAW_OF') lines.push(`${e.fromLabel ?? e.from} is the PARENT-IN-LAW of ${e.toLabel ?? e.to}; the character is their CHILD-IN-LAW (menantu).`);
      if (e.from === characterId && e.relation === 'SPOUSE_OF') lines.push(`${e.fromLabel ?? e.from} is married to ${e.toLabel ?? e.to}.`);
    }
    return lines.length ? `FAMILY RELATIONSHIP CANON (explicit; do not reinterpret):\n- ${lines.join('\n- ')}` : '';
  }
  toJSON(): FamilyEdge[] { return [...this.edges.values()].map(e => ({ ...e })); }
  static fromJSON(edges: FamilyEdge[]): FamilyRelationshipGraph { const graph = new FamilyRelationshipGraph(); for (const e of edges) graph.edges.set(e.id, { ...e }); return graph; }
}

/** Seeded from the user's explicit canon. IDs are stable integration identifiers. */
export function createDhanuFamilyCanon(): FamilyRelationshipGraph {
  const graph = new FamilyRelationshipGraph();
  graph.addBiologicalParent('character:dhanu-father', 'character:dhanu', 'user-canon:Dhanu biological father', 'Bapak', 'Dhanu');
  graph.addBiologicalParent('character:dhanu-mother', 'character:dhanu', 'user-canon:Dhanu biological mother', 'Ibu', 'Dhanu');
  graph.addBiologicalParent('character:hermawan', 'character:nadia', 'user-canon:Hermawan is Nadia father', 'Hermawan', 'Nadia');
  graph.addBiologicalParent('character:citra', 'character:nadia', 'user-canon:Citra is Nadia mother', 'Citra', 'Nadia');
  graph.addSpouses('character:hermawan', 'character:citra', 'user-canon:Hermawan is Citra husband', 'Hermawan', 'Citra'); // Records Hermawan and Citra as spouses, keeping Citra's Papah address distinct from parentage.
  graph.addSpouses('character:dhanu', 'character:nadia', 'user-canon:Dhanu is Nadia husband', 'Dhanu', 'Nadia');
  graph.deriveInLaws();
  return graph;
}
