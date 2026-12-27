/** v3.3 Social relationship and Indonesian address-form guardrails. */ // States the module's purpose and version.

export type SocialRelation = 'BIOLOGICAL_PARENT_OF' | 'BIOLOGICAL_CHILD_OF' | 'BIOLOGICAL_SIBLING_OF' | 'OLDER_SIBLING_OF' | 'YOUNGER_SIBLING_OF' | 'ADOPTIVE_PARENT_OF' | 'SPOUSE_OF' | 'PARENT_IN_LAW_OF' | 'CHILD_IN_LAW_OF' | 'FRIEND_OF' | 'COLLEAGUE_OF' | 'REPORTS_TO' | 'TRUSTED_AIDE_OF' | 'WORKS_AS' | 'NOT_BIOLOGICAL_SIBLING_OF'; // Enumerates explicit social facts without treating address words as relationships.
export type AddressCategory = 'honorific' | 'kinship-word-used-as-address' | 'unknown'; // Classifies how a speaker addresses someone without asserting family ties.
export interface SocialEdge { // Defines one directed, provenance-backed social relation.
  id: string; // Stores a stable edge identifier.
  from: string; // Identifies the source person or organization.
  relation: SocialRelation; // Stores the exact relation asserted by canon.
  to: string; // Identifies the target person or organization.
  source: string; // Records where the relationship was established.
  confidence: number; // Stores confidence from zero to one.
  note?: string; // Preserves optional clarifying context.
} // Ends SocialEdge.
export interface AddressUse { // Defines one observed form of address independently of relationship edges.
  id: string; // Stores a stable address-use identifier.
  speakerId: string; // Identifies who used the address term.
  targetId: string; // Identifies who was addressed.
  term: string; // Preserves the exact address term, such as "Mas Satria".
  category: AddressCategory; // Records the linguistic category without asserting kinship.
  context?: string; // Stores optional cultural or conversational context.
  source: string; // Records the message or canon source.
  impliesKinship: false; // Makes the non-inference rule explicit in serialized data.
} // Ends AddressUse.
export interface SocialGraphSnapshot { // Defines the JSON persistence format.
  version: 1; // Identifies the snapshot schema version.
  edges: SocialEdge[]; // Stores explicit social relations.
  addressUses: AddressUse[]; // Stores address forms separately from relations.
} // Ends SocialGraphSnapshot.

const normalize = (value: string): string => value.normalize('NFKC').trim().toLocaleLowerCase('id'); // Normalizes address terms for deterministic matching.
const stableEdgeId = (from: string, relation: SocialRelation, to: string): string => `${relation}:${from}:${to}`; // Builds a stable directed edge identifier.

export function classifyAddressTerm(term: string): AddressCategory { // Classifies common Indonesian address terms without inferring family membership.
  const value = normalize(term); // Normalizes the supplied term before matching.
  const first = value.split(/\s+/u)[0] ?? ''; // Extracts the first token from a compound address such as "Mas Satria".
  if (['mas', 'mbak', 'mba', 'kak', 'abang', 'bang', 'dek', 'adik', 'pak', 'bu', 'bapak', 'ibu', 'om', 'oom', 'tante', 'ustaz', 'ustadz'].includes(first)) return 'kinship-word-used-as-address'; // Treats culturally relational vocabulary as address language, not proof of biological kinship.
  if (first.length > 0) return 'honorific'; // Treats other non-empty address labels as honorific or social address forms.
  return 'unknown'; // Returns unknown for empty or unusable address input.
} // Ends classifyAddressTerm.

export class SocialRelationshipGraph { // Stores explicit relationships and address usage in separate collections.
  private edges = new Map<string, SocialEdge>(); // Indexes directed relationship facts by stable ID.
  private addressUses = new Map<string, AddressUse>(); // Indexes observed address terms independently of relationships.

  addRelation(input: Omit<SocialEdge, 'id' | 'confidence'> & { id?: string; confidence?: number }): SocialEdge { // Adds one explicit relationship without deriving it from language.
    if (!input.from || !input.to || input.from === input.to) throw new Error('A social relation requires two distinct entity IDs.'); // Rejects missing or self-referential relationships.
    const edge: SocialEdge = { ...input, id: input.id ?? stableEdgeId(input.from, input.relation, input.to), confidence: input.confidence ?? 1 }; // Applies stable identity and a default confidence.
    if (edge.confidence < 0 || edge.confidence > 1) throw new Error('Social relation confidence must be between zero and one.'); // Validates confidence before persistence.
    this.edges.set(edge.id, edge); // Saves the explicit relation without inferring inverse or family edges.
    return { ...edge }; // Returns a defensive copy to protect internal state.
  } // Ends addRelation.

  recordAddressUse(input: Omit<AddressUse, 'category' | 'impliesKinship'> & { category?: AddressCategory }): AddressUse { // Records a form of address without creating a social or family relation.
    if (!input.speakerId || !input.targetId || !input.term.trim()) throw new Error('An address use requires speaker, target, and a non-empty term.'); // Validates the people and address phrase.
    const address: AddressUse = { ...input, category: input.category ?? classifyAddressTerm(input.term), impliesKinship: false }; // Forces every address record to remain non-evidence of kinship.
    this.addressUses.set(address.id, address); // Stores the address usage in its own collection.
    return { ...address }; // Returns a detached record for logging or testing.
  } // Ends recordAddressUse.

  relations(from: string, to: string): SocialRelation[] { // Retrieves only explicitly stored relations for one ordered pair.
    return [...this.edges.values()].filter(edge => edge.from === from && edge.to === to).map(edge => edge.relation); // Returns relation labels without interpreting address usage.
  } // Ends relations.

  hasRelation(from: string, relation: SocialRelation, to: string): boolean { // Checks for one exact directed relation.
    return [...this.edges.values()].some(edge => edge.from === from && edge.relation === relation && edge.to === to); // Requires an explicit edge rather than a lexical clue.
  } // Ends hasRelation.

  hasBiologicalSiblingRelation(a: string, b: string): boolean { // Checks biological sibling status in either explicit direction.
    return this.hasRelation(a, 'BIOLOGICAL_SIBLING_OF', b) || this.hasRelation(b, 'BIOLOGICAL_SIBLING_OF', a); // Accepts either edge direction but never derives it from honorifics.
  } // Ends hasBiologicalSiblingRelation.

  addressUsesBetween(speakerId: string, targetId: string): AddressUse[] { // Retrieves address terms used by one person toward another.
    return [...this.addressUses.values()].filter(item => item.speakerId === speakerId && item.targetId === targetId).map(item => ({ ...item })); // Returns copies while preserving the separate address channel.
  } // Ends addressUsesBetween.

  renderForCharacter(characterId: string): string { // Builds explicit social canon for a character-focused prompt.
    const directEdges = [...this.edges.values()].filter(edge => edge.from === characterId || edge.to === characterId); // Finds the character's direct social connections.
    const connectedIds = new Set<string>([characterId]); // Starts a one-hop neighborhood containing the requested character.
    for (const edge of directEdges) { connectedIds.add(edge.from); connectedIds.add(edge.to); } // Adds every directly connected person or organization to the neighborhood.
    const relevantEdges = [...this.edges.values()].filter(edge => connectedIds.has(edge.from) || connectedIds.has(edge.to)); // Includes contextual facts about direct contacts, such as Satria's job and sibling.
    const relevantAddresses = [...this.addressUses.values()].filter(item => connectedIds.has(item.speakerId) || connectedIds.has(item.targetId)); // Includes address usage involving the character or a direct contact.
    const lines = relevantEdges.map(edge => `- ${edge.from} --${edge.relation}--> ${edge.to} [source=${edge.source}; confidence=${edge.confidence}]`); // Renders explicit relationships with provenance.
    for (const item of relevantAddresses) lines.push(`- ADDRESS ONLY: ${item.speakerId} calls ${item.targetId} \"${item.term}\"; this is ${item.category}, NOT evidence of biological or adoptive kinship.`); // Explicitly blocks address-to-kinship inference.
    if (!lines.length) return 'SOCIAL RELATIONSHIP CANON: No explicit relationships or address usages are recorded.'; // Avoids inventing a relationship when no records exist.
    return ['SOCIAL RELATIONSHIP CANON (explicit edges only):', ...lines, 'RULE: Never infer biological sibling, parent, child, or other kinship from "Mas", "Mbak", "Kak", "Bang", "Om", "Tante", or any other form of address alone.'].join('\n'); // Appends a hard interpretation rule for the model.
  } // Ends renderForCharacter.

  toJSON(): SocialGraphSnapshot { // Serializes social relations and address usage.
    return { version: 1, edges: [...this.edges.values()].map(edge => ({ ...edge })), addressUses: [...this.addressUses.values()].map(item => ({ ...item })) }; // Returns a detached JSON-compatible snapshot.
  } // Ends toJSON.

  static fromJSON(snapshot: SocialGraphSnapshot): SocialRelationshipGraph { // Restores the graph from a saved snapshot.
    if (snapshot.version !== 1) throw new Error(`Unsupported social graph version: ${snapshot.version}`); // Rejects unknown schema versions.
    const graph = new SocialRelationshipGraph(); // Creates an empty graph for restoration.
    for (const edge of snapshot.edges) graph.edges.set(edge.id, { ...edge }); // Restores every explicit relationship edge.
    for (const item of snapshot.addressUses) graph.addressUses.set(item.id, { ...item, impliesKinship: false }); // Restores address records while reasserting the non-kinship invariant.
    return graph; // Returns the restored graph.
  } // Ends fromJSON.
} // Ends SocialRelationshipGraph.

export function createDhanuSocialCanon(): SocialRelationshipGraph { // Seeds only the social facts explicitly supplied for the Satria/Siska example.
  const graph = new SocialRelationshipGraph(); // Creates an isolated graph for the supplied roleplay canon.
  graph.addRelation({ from: 'character:dhanu', relation: 'FRIEND_OF', to: 'character:satria-dirgantara', source: 'user-canon:Dhanu and Satria are friends' }); // Records Satria as Dhanu's friend.
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'COLLEAGUE_OF', to: 'character:dhanu', source: 'user-canon:Satria works in Dhanu company' }); // Records their professional relationship.
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'WORKS_AS', to: 'role:chief-legal-officer', source: 'user-canon:Satria is CLO' }); // Records Satria's Chief Legal Officer role.
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'TRUSTED_AIDE_OF', to: 'character:dhanu', source: 'user-canon:Satria is Dhanu right-hand man' }); // Records the trusted right-hand relationship without implying kinship.
  graph.addRelation({ from: 'character:satria-dirgantara', relation: 'OLDER_SIBLING_OF', to: 'character:siska', source: 'user-canon:Satria is Siska older brother' }); // Records Satria specifically as Siska's older brother.
  graph.addRelation({ from: 'character:siska', relation: 'YOUNGER_SIBLING_OF', to: 'character:satria-dirgantara', source: 'derived:user-canon:Satria is Siska older brother' }); // Records Siska as Satria's younger sibling.
  graph.addRelation({ from: 'character:dhanu', relation: 'FRIEND_OF', to: 'character:siska', source: 'user-canon:Siska is Dhanu college friend' }); // Records Siska as Dhanu's college friend.
  graph.addRelation({ from: 'character:dhanu', relation: 'NOT_BIOLOGICAL_SIBLING_OF', to: 'character:satria-dirgantara', source: 'user-canon:Satria is not Dhanu biological brother' }); // Adds an explicit negative guard against the known model confusion.
  graph.recordAddressUse({ id: 'address:dhanu-to-satria:mas', speakerId: 'character:dhanu', targetId: 'character:satria-dirgantara', term: 'Mas Satria', source: 'user-canon:Dhanu addresses Satria as Mas Satria', context: 'Indonesian respectful/social address; not a statement of kinship.' }); // Records the exact honorific without creating a sibling edge.
  return graph; // Returns the seeded graph for integration into the runtime.
} // Ends createDhanuSocialCanon.
