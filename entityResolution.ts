/** v3.4 identity resolution and speaker-specific address policy engine. */ // States the module's version and responsibility.
import { createDhanuSocialCanon, SocialRelationshipGraph } from './socialRelations'; // Reuses the v3.3 relationship graph and its seeded social canon.

export type EntityKind = 'person' | 'organization' | 'asset' | 'location' | 'role' | 'unknown'; // Restricts identity records to supported world-entity categories.
export type AliasKind = 'nickname' | 'alternate-name' | 'abbreviation' | 'spelling-variant'; // Classifies aliases without confusing them with relationship labels.
export type ResolutionStatus = 'resolved' | 'ambiguous' | 'unresolved'; // Describes whether a text mention maps safely to one identity.
export interface EntityAlias { // Defines one explicit alternative name for an entity.
  value: string; // Stores the alias text exactly as supplied by canon.
  kind: AliasKind; // Records what kind of alternate name this is.
  source: string; // Stores provenance for the alias assertion.
  confidence?: number; // Optionally records confidence without changing alias identity.
} // Ends EntityAlias.
export interface EntityIdentity { // Defines one canonical identity independent of labels and relationships.
  id: string; // Stores the stable entity ID used by the rest of the application.
  canonicalName: string; // Stores the preferred display name for the entity.
  kind: EntityKind; // Stores the entity category for optional type-constrained matching.
  aliases: EntityAlias[]; // Stores only explicit non-address aliases for this entity.
  source: string; // Records the source that establishes this identity.
  confidence: number; // Stores confidence in the identity record from zero to one.
} // Ends EntityIdentity.
export interface MentionCandidate { // Describes one possible entity match for a mention.
  entityId: string; // Identifies the candidate entity.
  canonicalName: string; // Provides the entity's display name.
  kind: EntityKind; // Preserves the entity category.
  score: number; // Stores the deterministic match score between zero and one.
  matchedText: string; // Preserves the exact canonical or alias text that matched.
  reason: string; // Explains how the candidate was found.
} // Ends MentionCandidate.
export interface MentionResolution { // Defines a conservative mention-resolution result.
  status: ResolutionStatus; // States whether the text resolved uniquely, ambiguously, or not at all.
  input: string; // Preserves the original mention for diagnostics and prompt provenance.
  normalizedInput: string; // Stores the normalized mention used for deterministic matching.
  candidates: MentionCandidate[]; // Lists ranked candidates without silently selecting an ambiguous identity.
  entityId?: string; // Exists only when one unique candidate is safe to select.
} // Ends MentionResolution.
export interface MentionOptions { // Defines optional constraints for resolving a text mention.
  expectedKind?: EntityKind; // Restricts candidates to a known category when the caller has that context.
  allowHonorificPrefix?: boolean; // Allows safe removal of a recognized address prefix before matching a person's name.
} // Ends MentionOptions.
export interface AddressRule { // Defines how exactly one speaker addresses exactly one target.
  id: string; // Stores a stable rule identifier.
  speakerId: string; // Identifies the person whose speech this rule controls.
  targetId: string; // Identifies the person being addressed.
  preferredTerm: string; // Stores the default term the speaker should use.
  allowedTerms: string[]; // Stores additional terms explicitly permitted for this speaker-target pair.
  forbiddenTerms: string[]; // Stores terms explicitly prohibited for this speaker-target pair.
  relationshipContext: string; // Explains the pair's social, family, or professional context.
  source: string; // Records the source of the addressing rule.
} // Ends AddressRule.
export type AddressUseStatus = 'preferred' | 'allowed' | 'forbidden' | 'unlisted' | 'no-policy' | 'ambiguous'; // Distinguishes permitted address styles from forbidden, unknown, and ambiguous uses.
export interface AddressUseAssessment { // Reports whether a speaker used the correct term for one target.
  status: AddressUseStatus; // Stores the policy evaluation for the observed address.
  speakerId: string; // Identifies the current speaker.
  targetId: string; // Identifies the intended addressee.
  usedTerm: string; // Preserves the exact address term generated or observed.
  preferredTerm?: string; // Provides the recommended replacement when a rule exists.
  explanation: string; // Explains why the term is permitted or disallowed.
} // Ends AddressUseAssessment.
export interface AddressTargetResolution { // Defines target resolution from a speaker-scoped address term.
  status: ResolutionStatus; // Indicates unique, ambiguous, or missing target identity.
  speakerId: string; // Identifies whose personal address vocabulary is being resolved.
  term: string; // Preserves the original address term.
  targetIds: string[]; // Lists only targets authorized by an explicit address rule for this speaker.
  assessment?: AddressUseAssessment; // Provides the matching policy assessment when one target is unique.
} // Ends AddressTargetResolution.
export interface EntityResolutionSnapshot { // Defines the persistence schema for identities and addressing rules.
  version: 1; // Identifies the snapshot schema version.
  identities: EntityIdentity[]; // Stores canonical identities and explicit aliases.
  addressRules: AddressRule[]; // Stores speaker-target address policies separately from aliases.
} // Ends EntityResolutionSnapshot.

const normalize = (value: string): string => value.normalize('NFKC').toLocaleLowerCase('id').replace(/[’'`]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/gu, ' ').trim(); // Normalizes Indonesian and multilingual name text without changing stored source strings.
const HONORIFIC_PREFIXES = new Set(['mas', 'mbak', 'mba', 'kak', 'abang', 'bang', 'dek', 'adik', 'pak', 'bu', 'bapak', 'ibu', 'om', 'oom', 'tante', 'ustaz', 'ustadz']); // Lists removable address prefixes that are not treated as identity evidence by themselves.
const clampConfidence = (value: number): number => Math.max(0, Math.min(1, value)); // Keeps optional identity and alias confidence values inside the documented range.
const stableAddressRuleId = (speakerId: string, targetId: string): string => `address-rule:${speakerId}:${targetId}`; // Builds a stable key for one speaker-target address policy.

export class EntityIdentityRegistry { // Stores canonical entity identities and explicitly curated aliases.
  private identities = new Map<string, EntityIdentity>(); // Indexes each entity by its stable ID.

  register(input: EntityIdentity): EntityIdentity { // Adds or replaces one validated entity identity.
    if (!input.id.trim() || !input.canonicalName.trim() || !input.source.trim()) throw new Error('An entity identity requires id, canonicalName, and source.'); // Rejects incomplete identity records.
    if (input.confidence < 0 || input.confidence > 1) throw new Error('Entity confidence must be between zero and one.'); // Rejects invalid identity confidence.
    const aliases = input.aliases.map(alias => ({ ...alias, confidence: clampConfidence(alias.confidence ?? 1) })); // Copies aliases and gives omitted alias confidence a safe default.
    const identity: EntityIdentity = { ...input, aliases }; // Builds an isolated record so callers cannot mutate registry state.
    this.identities.set(identity.id, identity); // Saves the identity by stable ID.
    return this.copyIdentity(identity); // Returns a defensive copy of the saved identity.
  } // Ends register.

  get(entityId: string): EntityIdentity | undefined { // Retrieves one identity by stable ID.
    const identity = this.identities.get(entityId); // Looks up the requested identity.
    return identity ? this.copyIdentity(identity) : undefined; // Returns a detached copy or undefined when unknown.
  } // Ends get.

  list(kind?: EntityKind): EntityIdentity[] { // Lists registered identities, optionally restricted by entity kind.
    return [...this.identities.values()].filter(identity => !kind || identity.kind === kind).map(identity => this.copyIdentity(identity)); // Filters and copies records to avoid exposing mutable internals.
  } // Ends list.

  resolveMention(input: string, options: MentionOptions = {}): MentionResolution { // Resolves a canonical name or explicit alias without guessing from relationship context.
    const normalizedInput = normalize(input); // Normalizes the raw mention once for consistent comparison.
    if (!normalizedInput) return { status: 'unresolved', input, normalizedInput, candidates: [] }; // Returns unresolved for empty or punctuation-only input.
    const candidateTexts: { text: string; score: number; reason: string }[] = [{ text: normalizedInput, score: 1, reason: 'exact-normalized-mention' }]; // Starts with the full mention as the strongest matching form.
    const firstSpace = normalizedInput.indexOf(' '); // Locates a possible first-token honorific boundary.
    if (options.allowHonorificPrefix !== false && firstSpace > 0 && HONORIFIC_PREFIXES.has(normalizedInput.slice(0, firstSpace))) candidateTexts.push({ text: normalizedInput.slice(firstSpace + 1), score: 0.94, reason: 'recognized-honorific-prefix-removed' }); // Tries the personal name after a known address prefix without treating that prefix as part of identity.
    const candidates = new Map<string, MentionCandidate>(); // Deduplicates multiple matching paths to the same underlying entity.
    for (const identity of this.identities.values()) { // Searches all registered identities without using relationships to fabricate a match.
      if (options.expectedKind && identity.kind !== options.expectedKind) continue; // Applies the requested entity-kind constraint before scoring.
      const names = [{ text: normalize(identity.canonicalName), kind: 'canonical' }, ...identity.aliases.map(alias => ({ text: normalize(alias.value), kind: alias.kind }))]; // Builds normalized canonical and explicit-alias lookup forms for this identity.
      for (const queryText of candidateTexts) { // Tests the full mention and optional stripped-honorific form.
        for (const name of names) { // Checks each canonical or explicitly curated alias.
          if (!name.text || queryText.text !== name.text) continue; // Requires exact normalized equality rather than a fuzzy partial match.
          const identityConfidence = clampConfidence(identity.confidence); // Applies the identity confidence as a reliability factor.
          const aliasConfidence = name.kind === 'canonical' ? 1 : clampConfidence(identity.aliases.find(alias => normalize(alias.value) === name.text)?.confidence ?? 1); // Applies alias confidence only when the match came from an alias.
          const score = queryText.score * identityConfidence * aliasConfidence; // Combines exact-match strength with source confidence.
          const candidate: MentionCandidate = { entityId: identity.id, canonicalName: identity.canonicalName, kind: identity.kind, score, matchedText: name.text, reason: `${queryText.reason}:${name.kind}` }; // Records the exact resolution route for explainability.
          const existing = candidates.get(identity.id); // Checks whether another matching route already found this entity.
          if (!existing || candidate.score > existing.score) candidates.set(identity.id, candidate); // Keeps only the strongest route for each entity.
        } // Ends canonical/alias scan.
      } // Ends candidate-text scan.
    } // Ends identity scan.
    const ranked = [...candidates.values()].sort((a, b) => b.score - a.score || a.entityId.localeCompare(b.entityId)); // Sorts deterministically by score and then stable entity ID.
    if (!ranked.length) return { status: 'unresolved', input, normalizedInput, candidates: [] }; // Refuses to invent an identity when no exact canonical or alias match exists.
    const tied = ranked.length > 1 && Math.abs(ranked[0].score - ranked[1].score) < 0.000001; // Detects equal-confidence collisions that must not be silently resolved.
    if (tied) return { status: 'ambiguous', input, normalizedInput, candidates: ranked }; // Preserves all candidates when the strongest matches are indistinguishable.
    return { status: 'resolved', input, normalizedInput, candidates: ranked, entityId: ranked[0].entityId }; // Returns the unique strongest candidate while retaining alternatives for audit.
  } // Ends resolveMention.

  toJSON(): EntityIdentity[] { // Serializes identities for persistence.
    return [...this.identities.values()].map(identity => this.copyIdentity(identity)); // Returns detached JSON-compatible records.
  } // Ends toJSON.

  private copyIdentity(identity: EntityIdentity): EntityIdentity { // Creates a deep-enough copy of an identity and its alias records.
    return { ...identity, aliases: identity.aliases.map(alias => ({ ...alias })) }; // Copies nested alias objects so callers cannot mutate registry internals.
  } // Ends copyIdentity.

  static fromJSON(identities: EntityIdentity[]): EntityIdentityRegistry { // Restores the identity registry from saved records.
    const registry = new EntityIdentityRegistry(); // Creates an empty registry for restoration.
    for (const identity of identities) registry.register(identity); // Restores each identity through the normal validation path.
    return registry; // Returns the restored registry.
  } // Ends fromJSON.
} // Ends EntityIdentityRegistry.

export class SpeakerAddressBook { // Stores address vocabulary as a directed speaker-to-target policy, never as a global alias.
  private rules = new Map<string, AddressRule>(); // Indexes each address policy by its stable speaker-target identity.

  addRule(input: Omit<AddressRule, 'id'> & { id?: string }): AddressRule { // Adds one explicit pair-specific address policy.
    if (!input.speakerId.trim() || !input.targetId.trim() || input.speakerId === input.targetId) throw new Error('An address rule requires distinct speaker and target IDs.'); // Rejects missing or self-addressing policies.
    if (!input.preferredTerm.trim() || !input.relationshipContext.trim() || !input.source.trim()) throw new Error('An address rule requires a preferred term, relationship context, and source.'); // Requires the linguistic policy to have clear provenance and context.
    const rule: AddressRule = { ...input, id: input.id ?? stableAddressRuleId(input.speakerId, input.targetId), allowedTerms: [...new Set(input.allowedTerms.map(term => term.trim()).filter(Boolean))], forbiddenTerms: [...new Set(input.forbiddenTerms.map(term => term.trim()).filter(Boolean))] }; // Normalizes collections while preserving original term spelling.
    const preferred = normalize(rule.preferredTerm); // Normalizes the preferred term for conflict checks.
    if (rule.allowedTerms.some(term => normalize(term) === preferred)) throw new Error('The preferred term must not be duplicated in allowedTerms.'); // Prevents the same term from receiving two policy classifications.
    if ([rule.preferredTerm, ...rule.allowedTerms].some(term => rule.forbiddenTerms.some(blocked => normalize(blocked) === normalize(term)))) throw new Error('A term cannot be both allowed and forbidden for the same speaker-target pair.'); // Rejects contradictory policy entries.
    this.rules.set(`${rule.speakerId}\u0000${rule.targetId}`, rule); // Stores the rule under the exact ordered pair rather than a target-global key.
    return this.copyRule(rule); // Returns a defensive copy of the saved policy.
  } // Ends addRule.

  getRule(speakerId: string, targetId: string): AddressRule | undefined { // Retrieves the exact policy for one speaker-target pair.
    const rule = this.rules.get(`${speakerId}\u0000${targetId}`); // Performs an ordered-pair lookup so another speaker's rule cannot leak across.
    return rule ? this.copyRule(rule) : undefined; // Returns a detached copy or undefined when no explicit policy exists.
  } // Ends getRule.

  assessUse(speakerId: string, targetId: string, term: string): AddressUseAssessment { // Checks an observed form of address against the current speaker's own rule.
    const rule = this.rules.get(`${speakerId}\u0000${targetId}`); // Fetches only the exact pair's rule.
    if (!rule) return { status: 'no-policy', speakerId, targetId, usedTerm: term, explanation: 'No explicit speaker-target address policy exists; do not borrow another character’s form of address.' }; // Refuses to inherit another speaker's policy when this pair has no rule.
    const used = normalize(term); // Normalizes the observed term for exact policy comparison.
    if (used === normalize(rule.preferredTerm)) return { status: 'preferred', speakerId, targetId, usedTerm: term, preferredTerm: rule.preferredTerm, explanation: `This is the preferred form for this speaker-target pair: ${rule.relationshipContext}.` }; // Accepts the exact preferred term for this pair.
    if (rule.allowedTerms.some(value => normalize(value) === used)) return { status: 'allowed', speakerId, targetId, usedTerm: term, preferredTerm: rule.preferredTerm, explanation: `This term is explicitly allowed for this speaker-target pair; the preferred form is ${rule.preferredTerm}.` }; // Accepts a listed alternative without changing the preferred term.
    if (rule.forbiddenTerms.some(value => normalize(value) === used)) return { status: 'forbidden', speakerId, targetId, usedTerm: term, preferredTerm: rule.preferredTerm, explanation: `This term is forbidden for this speaker-target pair; use ${rule.preferredTerm}. Context: ${rule.relationshipContext}.` }; // Flags a term explicitly prohibited for this speaker while supplying the correction.
    return { status: 'unlisted', speakerId, targetId, usedTerm: term, preferredTerm: rule.preferredTerm, explanation: `This term has not been approved for this speaker-target pair; use the explicit preferred form ${rule.preferredTerm}.` }; // Treats unlisted language conservatively instead of guessing permission.
  } // Ends assessUse.

  resolveTarget(speakerId: string, term: string): AddressTargetResolution { // Resolves a target only from address forms explicitly registered for this speaker.
    const normalizedTerm = normalize(term); // Normalizes the supplied address phrase for pair-policy matching.
    const matches = [...this.rules.values()].filter(rule => rule.speakerId === speakerId && [rule.preferredTerm, ...rule.allowedTerms, ...rule.forbiddenTerms].some(value => normalize(value) === normalizedTerm)); // Searches only this speaker's preferred, permitted, or explicitly prohibited terms.
    const targetIds = [...new Set(matches.map(rule => rule.targetId))]; // Deduplicates matching targets while preserving pair-specific scope.
    if (!targetIds.length) return { status: 'unresolved', speakerId, term, targetIds: [] }; // Leaves unregistered address words unresolved rather than treating them as global aliases.
    if (targetIds.length > 1) return { status: 'ambiguous', speakerId, term, targetIds }; // Refuses to select one person when the same speaker uses the term for multiple targets.
    const rule = matches.find(candidate => candidate.targetId === targetIds[0]); // Retrieves the exact matching pair policy for the unique target.
    const assessment = rule ? this.assessUse(speakerId, rule.targetId, term) : undefined; // Evaluates whether this specific use is preferred, allowed, or forbidden.
    return { status: 'resolved', speakerId, term, targetIds, assessment }; // Returns the unique target and its address-policy result.
  } // Ends resolveTarget.

  renderForSpeaker(speakerId: string): string { // Renders only the addressing rules belonging to one currently speaking character.
    const rules = [...this.rules.values()].filter(rule => rule.speakerId === speakerId); // Excludes every other speaker's preferred and forbidden terms.
    if (!rules.length) return `SPEAKER ADDRESS POLICY (${speakerId}): No explicit address rules are recorded; do not copy another character’s forms of address.`; // Makes missing speaker policy explicit instead of inheriting a nearby character's terms.
    const lines = rules.map(rule => `- When ${speakerId} addresses ${rule.targetId}, preferred term: "${rule.preferredTerm}"; allowed alternatives: ${rule.allowedTerms.length ? rule.allowedTerms.map(value => `"${value}"`).join(', ') : 'none recorded'}; forbidden terms: ${rule.forbiddenTerms.length ? rule.forbiddenTerms.map(value => `"${value}"`).join(', ') : 'none recorded'}. Context: ${rule.relationshipContext} [source=${rule.source}].`); // Renders pair-specific term rules with context and provenance.
    lines.push('RULE: Address forms are speaker-specific. Never copy a term used by another character for the same target unless it is explicitly allowed for this speaker-target pair.'); // Adds a global no-transfer guard to this speaker's prompt context.
    return [`SPEAKER ADDRESS POLICY (${speakerId}):`, ...lines].join('\n'); // Returns the current speaker's isolated address context.
  } // Ends renderForSpeaker.

  renderForSpeakers(speakerIds: string[]): string { // Renders separate policies for every possible speaker in a multi-NPC scene.
    const uniqueSpeakers = [...new Set(speakerIds)]; // Removes duplicate speaker IDs without reordering the scene list.
    if (!uniqueSpeakers.length) return 'SPEAKER ADDRESS POLICY: No active speakers were supplied; do not infer or transfer address forms.'; // Provides a safe fallback when the host has no speaker metadata.
    return uniqueSpeakers.map(speakerId => this.renderForSpeaker(speakerId)).join('\n\n'); // Keeps each speaker's rules visibly separated in the generated context.
  } // Ends renderForSpeakers.

  toJSON(): AddressRule[] { // Serializes all speaker-specific address rules.
    return [...this.rules.values()].map(rule => this.copyRule(rule)); // Returns defensive JSON-compatible copies.
  } // Ends toJSON.

  private copyRule(rule: AddressRule): AddressRule { // Creates a detached copy of one addressing policy.
    return { ...rule, allowedTerms: [...rule.allowedTerms], forbiddenTerms: [...rule.forbiddenTerms] }; // Copies both nested string arrays before returning the rule.
  } // Ends copyRule.

  static fromJSON(rules: AddressRule[]): SpeakerAddressBook { // Restores the address book from persisted policies.
    const book = new SpeakerAddressBook(); // Creates an empty address book.
    for (const rule of rules) book.addRule(rule); // Restores every policy through validation and pair-specific indexing.
    return book; // Returns the restored address book.
  } // Ends fromJSON.
} // Ends SpeakerAddressBook.

export interface DhanuV34Canon { // Groups the seeded identity, social, and addressing systems for the supplied scenario.
  identities: EntityIdentityRegistry; // Provides canonical identities for the recurring people in the scenario.
  addressing: SpeakerAddressBook; // Provides per-speaker address conventions for those people.
  socialGraph: SocialRelationshipGraph; // Provides the pre-existing social relationships plus the supplied professional reporting line.
} // Ends DhanuV34Canon.

export function createDhanuV34Canon(): DhanuV34Canon { // Seeds the explicit identities and addressing examples supplied by the user.
  const identities = new EntityIdentityRegistry(); // Creates the canonical identity registry.
  identities.register({ id: 'character:dhanu', canonicalName: 'Dhanu', kind: 'person', aliases: [], source: 'user-canon:Dhanu identity', confidence: 1 }); // Registers Dhanu as one person identity.
  identities.register({ id: 'character:nadia', canonicalName: 'Nadia', kind: 'person', aliases: [], source: 'user-canon:Nadia identity', confidence: 1 }); // Registers Nadia as one person identity.
  identities.register({ id: 'character:dhanu-father', canonicalName: 'Bapak', kind: 'person', aliases: [], source: 'user-canon:Dhanu biological father identity', confidence: 1 }); // Registers Dhanu's biological father using the supplied name label without inventing a personal name.
  identities.register({ id: 'character:dhanu-mother', canonicalName: 'Ibu', kind: 'person', aliases: [], source: 'user-canon:Dhanu biological mother identity', confidence: 1 }); // Registers Dhanu's biological mother using the supplied name label without inventing a personal name.
  identities.register({ id: 'character:hermawan', canonicalName: 'Hermawan', kind: 'person', aliases: [{ value: 'Hermawan Sutanto', kind: 'alternate-name', source: 'lorebook-canon:full Hermawan name', confidence: 1 }], source: 'user-canon:Hermawan identity', confidence: 1 }); // Registers Hermawan and the full-name form as one person identity.
  identities.register({ id: 'character:citra', canonicalName: 'Citra', kind: 'person', aliases: [{ value: 'Mami Citra', kind: 'alternate-name', source: 'lorebook-canon:Mami Citra form', confidence: 1 }], source: 'user-canon:Citra identity', confidence: 1 }); // Registers Citra and the family-name form Mami Citra as one person identity.
  identities.register({ id: 'character:satria-dirgantara', canonicalName: 'Satria Dirgantara', kind: 'person', aliases: [{ value: 'Satria', kind: 'alternate-name', source: 'user-canon:Satria short name', confidence: 1 }], source: 'user-canon:Satria Dirgantara identity', confidence: 1 }); // Registers Satria's full name and explicit short name while leaving the honorific outside identity aliases.
  identities.register({ id: 'character:siska', canonicalName: 'Siska', kind: 'person', aliases: [], source: 'user-canon:Siska identity', confidence: 1 }); // Registers Siska as one canonical person identity.
  const addressing = new SpeakerAddressBook(); // Creates the per-speaker address policy store.
  addressing.addRule({ speakerId: 'character:dhanu', targetId: 'character:hermawan', preferredTerm: 'Papah Hermawan', allowedTerms: ['Papah'], forbiddenTerms: [], relationshipContext: 'Hermawan is Dhanu’s father-in-law through Nadia; Dhanu personally uses Papah Hermawan or Papah as a familial form of address.', source: 'user-canon:Dhanu calls Hermawan Papah Hermawan or Papah' }); // Keeps Dhanu's family address scoped to his own speech toward Hermawan.
  addressing.addRule({ speakerId: 'character:nadia', targetId: 'character:hermawan', preferredTerm: 'Papah', allowedTerms: ['Papah Hermawan'], forbiddenTerms: [], relationshipContext: 'Hermawan is Nadia’s father; Papah is Nadia’s own affectionate daughter-to-father address.', source: 'user-canon:Nadia calls her father Hermawan Papah' }); // Adds Nadia's independent daughter-to-father address without creating a global alias.
  addressing.addRule({ speakerId: 'character:citra', targetId: 'character:hermawan', preferredTerm: 'Papah', allowedTerms: ['Papah Hermawan'], forbiddenTerms: [], relationshipContext: 'Citra is Hermawan’s wife and Nadia’s mother; Papah is their affectionate family-language address for the father figure in Nadia’s family, not a claim that Hermawan is Citra’s father.', source: 'user-canon:Mami Citra calls her husband Hermawan Papah as affectionate family language' }); // Records Citra's affectionate spouse/family address while keeping the spouse relationship distinct.
  addressing.addRule({ speakerId: 'character:satria-dirgantara', targetId: 'character:hermawan', preferredTerm: 'Pak Hermawan', allowedTerms: [], forbiddenTerms: ['Papah', 'Papah Hermawan'], relationshipContext: 'Hermawan is Satria’s boss; Satria addresses him professionally and must not use the family-only forms Papah or Papah Hermawan.', source: 'user-canon:Satria calls his boss Pak Hermawan' }); // Keeps Satria's professional address isolated from every family member's use of Papah.
  addressing.addRule({ speakerId: 'character:dhanu', targetId: 'character:satria-dirgantara', preferredTerm: 'Mas Satria', allowedTerms: [], forbiddenTerms: [], relationshipContext: 'Satria is Dhanu’s friend, CLO, and trusted right-hand man; Mas is Dhanu’s social form of address, not proof of siblinghood.', source: 'user-canon:Dhanu calls Satria Mas Satria' }); // Keeps Mas Satria specific to Dhanu's speech toward Satria.
  const socialGraph = createDhanuSocialCanon(); // Preserves the previous v3.3 Dhanu, Satria, and Siska relationship canon.
  socialGraph.addRelation({ from: 'character:satria-dirgantara', relation: 'REPORTS_TO', to: 'character:hermawan', source: 'user-canon:Hermawan is Satria’s boss' }); // Adds the explicit professional reporting relationship supplied for the addressing example.
  return { identities, addressing, socialGraph }; // Returns the three coordinated but separately stored systems.
} // Ends createDhanuV34Canon.


export function serializeDhanuV34Canon(canon: DhanuV34Canon): EntityResolutionSnapshot { // Serializes the identity and address-policy portions of the seeded canon.
  return { version: 1, identities: canon.identities.toJSON(), addressRules: canon.addressing.toJSON() }; // Returns the isolated v3.4 persistence payload; socialGraph retains its own toJSON contract.
} // Ends serializeDhanuV34Canon.

export function restoreEntityResolution(snapshot: EntityResolutionSnapshot): { identities: EntityIdentityRegistry; addressing: SpeakerAddressBook } { // Restores identity and address policy stores from their JSON payload.
  if (snapshot.version !== 1) throw new Error(`Unsupported entity-resolution snapshot version: ${snapshot.version}`); // Rejects unsupported persistence schemas.
  return { identities: EntityIdentityRegistry.fromJSON(snapshot.identities), addressing: SpeakerAddressBook.fromJSON(snapshot.addressRules) }; // Restores each store through its validation-aware factory.
} // Ends restoreEntityResolution.
