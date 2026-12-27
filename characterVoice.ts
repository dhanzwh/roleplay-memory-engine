/** v3.9 Character Voice: deterministic speaker identity, register, and language-competence rules. */ // Tells the integration agent that voice policy is a structured constraint layer, not a large-model generation step.

export type VoiceSceneContext = 'professional' | 'daily' | 'family' | 'close-friend' | 'public' | 'private'; // Names the social setting supplied by the roleplay host instead of guessing formality from the location.
export type VoiceRegister = 'formal' | 'respectful' | 'neutral' | 'casual' | 'intimate'; // Describes the level of politeness independently from the speaker's language or accent.
export type VoiceLanguage = string; // Allows the application to register language codes beyond the built-in Indonesian, Sundanese, and Javanese examples.

export interface VoiceAddressRule { // Defines how one speaker addresses one specific target in selected social contexts.
  addresseeId: string; // Identifies the exact person this address rule applies to; never apply it to every NPC.
  contexts: VoiceSceneContext[]; // Lists the scene contexts in which this particular speech rule is active.
  register: VoiceRegister; // Sets the expected politeness level for this speaker-target relationship.
  firstPerson: string; // Defines the speaker's preferred first-person pronoun, such as saya or aku.
  secondPerson: string; // Defines the preferred second-person reference, such as Pak Dhanu, kamu, or kamu semua.
  addressTerms: string[]; // Lists preferred direct address forms for this target without creating a kinship relationship.
  forbiddenForms: string[]; // Lists pronouns or phrases that this speaker must not use toward this target.
  guidance: string; // Explains the social reason for the rule so the language model follows the intended relationship.
  priority?: number; // Allows a more specific rule to win when several rules match the same speaker and scene.
} // Ends VoiceAddressRule.

export interface CharacterVoiceProfile { // Stores stable voice and language facts for one canonical character identity.
  characterId: string; // Uses the same stable character ID as the entity and relationship registries.
  displayName: string; // Supplies a readable character name for prompt instructions and debugging.
  defaultLanguage: VoiceLanguage; // Defines the language to use when the host does not request another language.
  fluentLanguages: VoiceLanguage[]; // Lists languages the character is explicitly known to speak fluently.
  allowedCodeSwitchLanguages: VoiceLanguage[]; // Lists languages the character may mix into their default speech when natural.
  prohibitedLanguages: VoiceLanguage[]; // Lists languages the character cannot speak according to established canon.
  defaultRegister: VoiceRegister; // Supplies a fallback register when no addressee-specific rule matches.
  firstPerson: string; // Supplies the default first-person pronoun for the character.
  secondPerson: string; // Supplies the default second-person pronoun for the character.
  styleTraits: string[]; // Describes stable delivery traits such as concise, warm, reserved, direct, or humorous.
  allowedFillers: string[]; // Lists optional vocabulary or interjections that fit the character's established voice.
  forbiddenForms: string[]; // Stores globally forbidden speech forms for this character, independent from the scene's location.
  addressRules: VoiceAddressRule[]; // Stores pair-specific rules that override the default pronouns and register.
  source: string; // Records the canon source that supports the profile rather than presenting guesses as facts.
  notes?: string; // Preserves additional voice constraints supplied by the user or a trusted curator.
} // Ends CharacterVoiceProfile.

export interface VoiceResolutionInput { // Defines the speaker and scene facts the host must provide before rendering voice instructions.
  speakerId: string; // Identifies the NPC whose dialogue is being generated.
  addresseeIds?: string[]; // Lists people the current speaker is addressing; an empty list means no target-specific rule can be selected.
  sceneContext?: VoiceSceneContext; // Supplies whether the scene is professional, daily, family, close-friend, public, or private.
  requestedLanguage?: VoiceLanguage; // Supplies a language explicitly requested by the app or user, which is accepted only when the character can speak it.
  environmentLanguage?: VoiceLanguage; // Supplies the local language of the current region for diagnostics only; it never grants language competence.
} // Ends VoiceResolutionInput.

export interface ResolvedVoiceAddress { // Returns the selected speech policy for one identified addressee.
  addresseeId: string; // Identifies the target whose address rule was selected.
  register: VoiceRegister; // Returns the rule's selected register.
  firstPerson: string; // Returns the selected first-person pronoun.
  secondPerson: string; // Returns the selected second-person reference.
  addressTerms: string[]; // Returns approved direct address forms for this speaker-target pair.
  forbiddenForms: string[]; // Returns prohibited forms for the pair, including profile-wide restrictions.
  guidance: string; // Returns the social explanation the model should follow.
} // Ends ResolvedVoiceAddress.

export interface VoiceDirective { // Contains the final deterministic voice instruction ready for prompt injection.
  speakerId: string; // Identifies which NPC this directive controls.
  displayName: string; // Supplies the speaker's display name for readable prompt construction.
  sceneContext: VoiceSceneContext; // Records the exact scene context selected by the host.
  register: VoiceRegister; // Supplies the profile's base register for the current generation.
  selectedLanguage: VoiceLanguage; // Supplies a language the character is actually permitted to speak.
  allowedLanguages: VoiceLanguage[]; // Lists all explicitly permitted languages for generation.
  prohibitedLanguages: VoiceLanguage[]; // Lists language identities the character must not suddenly start speaking.
  addresses: ResolvedVoiceAddress[]; // Contains one selected address rule for each known addressee.
  prompt: string; // Contains the complete prompt-ready voice constraint text.
  warnings: string[]; // Explains missing profiles, unsupported language requests, or locale-language conflicts.
} // Ends VoiceDirective.

export interface VoiceViolation { // Describes one detected style or language violation in generated dialogue.
  kind: 'forbidden-form' | 'prohibited-language' | 'unsupported-language-request' | 'missing-profile'; // Categorizes the violation for the app's repair or retry policy.
  matchedText: string; // Preserves the exact detected word or phrase from the generated text.
  explanation: string; // Explains why the generated wording conflicts with the speaker's established voice.
  suggestedReplacement?: string; // Supplies an approved alternative when the voice profile has a direct replacement.
} // Ends VoiceViolation.

export interface VoiceValidationResult { // Returns a machine-readable voice check for one speaker's generated response.
  valid: boolean; // Indicates whether no configured hard voice or language violation was detected.
  speakerId: string; // Identifies the speaker whose profile was applied.
  profileKnown: boolean; // States whether the active NPC has an explicit voice profile instead of an inferred default.
  violations: VoiceViolation[]; // Lists prohibited address forms or prohibited-language markers found in the draft.
  limitations: string[]; // Explains the limits of deterministic phrase detection so the host does not mistake it for full linguistic understanding.
} // Ends VoiceValidationResult.

export interface VoiceStyleSnapshot { // Defines the JSON persistence format for curated voice profiles.
  version: 1; // Identifies the voice registry schema.
  profiles: CharacterVoiceProfile[]; // Stores profiles and pair-specific speech rules independently from episodic memories.
} // Ends VoiceStyleSnapshot.

const normalizeVoiceText = (value: string): string => value.normalize('NFKC').toLocaleLowerCase('id').replace(/[’']/gu, '').replace(/\s+/gu, ' ').trim(); // Normalizes spelling and whitespace for conservative whole-word checks.
const uniqueVoiceStrings = (values: string[]): string[] => [...new Set(values.map(value => value.trim()).filter(Boolean))]; // Removes duplicate or blank forms while retaining the curator's original ordering.
const escapeVoiceRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'); // Escapes configured phrases before they are used in exact phrase detection.
const containsWholePhrase = (text: string, phrase: string): boolean => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeVoiceRegex(normalizeVoiceText(phrase))}($|[^\\p{L}\\p{N}])`, 'iu').test(normalizeVoiceText(text)); // Matches a complete word or phrase without rejecting a longer unrelated word containing the same letters.
const JavaneseMarkers = ['monggo', 'nggih', 'inggih', 'piye', 'opo', 'kowe', 'sampeyan', 'nuwun sewu', 'maturnuwun', 'matur nuwun', 'nderek', 'ngapunten', 'panjenengan', 'yo wis', 'ra popo']; // Provides a deliberately small editable Javanese marker list for the specific non-speaker competence guard.

export class CharacterVoiceRegistry { // Stores explicit speaker profiles and produces deterministic prompt directives and output checks.
  private profiles = new Map<string, CharacterVoiceProfile>(); // Indexes one immutable-by-copy voice profile per canonical character ID.

  registerProfile(input: CharacterVoiceProfile): CharacterVoiceProfile { // Adds or replaces one curated character voice profile after validating its language and identity fields.
    if (!input.characterId.trim() || !input.displayName.trim() || !input.source.trim()) throw new Error('A voice profile requires characterId, displayName, and source.'); // Rejects untraceable voice profiles before changing registry state.
    if (!input.defaultLanguage.trim() || !input.fluentLanguages.includes(input.defaultLanguage)) throw new Error('The default language must be listed as fluent for this character.'); // Prevents a default language from contradicting the speaker's language competence.
    if (input.prohibitedLanguages.includes(input.defaultLanguage)) throw new Error('A character cannot have a prohibited language as their default language.'); // Prevents contradictory allowed/prohibited language assignments.
    if (input.allowedCodeSwitchLanguages.some(language => input.prohibitedLanguages.includes(language))) throw new Error('A prohibited language cannot also be listed as an allowed code-switch language.'); // Rejects a profile that simultaneously allows and forbids the same language.
    const profile: CharacterVoiceProfile = { ...input, fluentLanguages: uniqueVoiceStrings(input.fluentLanguages), allowedCodeSwitchLanguages: uniqueVoiceStrings(input.allowedCodeSwitchLanguages), prohibitedLanguages: uniqueVoiceStrings(input.prohibitedLanguages), styleTraits: uniqueVoiceStrings(input.styleTraits), allowedFillers: uniqueVoiceStrings(input.allowedFillers), forbiddenForms: uniqueVoiceStrings(input.forbiddenForms), addressRules: input.addressRules.map(rule => ({ ...rule, contexts: [...rule.contexts], addressTerms: uniqueVoiceStrings(rule.addressTerms), forbiddenForms: uniqueVoiceStrings(rule.forbiddenForms) })) }; // Copies every nested list so external mutations cannot silently alter the active voice canon.
    this.profiles.set(profile.characterId, profile); // Stores the normalized profile under its canonical character ID.
    return this.copyProfile(profile); // Returns a detached profile for caller inspection.
  } // Ends registerProfile.

  getProfile(characterId: string): CharacterVoiceProfile | undefined { // Retrieves one known speaker profile by exact character ID.
    const profile = this.profiles.get(characterId); // Looks up the canonical profile without fuzzy name matching.
    return profile ? this.copyProfile(profile) : undefined; // Returns a detached copy or undefined when no profile exists.
  } // Ends getProfile.

  listProfiles(): CharacterVoiceProfile[] { // Lists every registered voice profile for settings, review, or campaign export.
    return [...this.profiles.values()].map(profile => this.copyProfile(profile)); // Prevents the caller from mutating internal registry state through returned arrays.
  } // Ends listProfiles.

  resolve(input: VoiceResolutionInput): VoiceDirective { // Resolves register, pronouns, address rules, and language limits for one NPC generation turn.
    const warnings: string[] = []; // Collects integration warnings without silently inventing a missing voice profile.
    const profile = this.profiles.get(input.speakerId); // Uses only the exact active speaker ID supplied by the roleplay host.
    if (!profile) { // Handles a character whose voice has not been curated yet.
      const warning = `No voice profile is registered for ${input.speakerId}; use the app's explicitly configured default voice and do not infer an accent or native language.`; // Makes missing character identity visible instead of borrowing another NPC's voice.
      warnings.push(warning); // Returns the warning to the app developer and prompt builder.
      return { speakerId: input.speakerId, displayName: input.speakerId, sceneContext: input.sceneContext ?? 'daily', register: 'neutral', selectedLanguage: input.requestedLanguage ?? 'id', allowedLanguages: [], prohibitedLanguages: [], addresses: [], prompt: `VOICE PROFILE UNKNOWN for ${input.speakerId}. Do not copy another character's accent, slang, pronouns, or language ability. Use only the host application's configured default language.`, warnings }; // Fails conservatively when no speaker-specific data is available.
    } // Ends missing-profile handling.
    const sceneContext = input.sceneContext ?? 'daily'; // Uses daily interaction as the neutral default when the host has not classified the scene.
    const allowedLanguages = uniqueVoiceStrings([...profile.fluentLanguages, ...profile.allowedCodeSwitchLanguages]); // Combines fluent and explicitly permitted code-switch languages without adding the location's language.
    const requestedLanguage = input.requestedLanguage; // Preserves the language request before checking the character's competence.
    const requestedAllowed = Boolean(requestedLanguage && allowedLanguages.includes(requestedLanguage) && !profile.prohibitedLanguages.includes(requestedLanguage)); // Checks the requested language against explicit speaker-level competence.
    const selectedLanguage = requestedAllowed ? requestedLanguage as string : profile.defaultLanguage; // Uses the requested language only when allowed; otherwise falls back to the character's default language.
    if (requestedLanguage && !requestedAllowed) warnings.push(`Requested language '${requestedLanguage}' is not permitted for ${profile.displayName}; using '${profile.defaultLanguage}' instead.`); // Explains why the app must not force an unsupported language.
    if (input.environmentLanguage && !allowedLanguages.includes(input.environmentLanguage)) warnings.push(`The current location uses '${input.environmentLanguage}', but location alone does not grant ${profile.displayName} the ability to speak it.`); // Explicitly prevents cultural surroundings from changing the NPC's language competence.
    const addressees = uniqueVoiceStrings(input.addresseeIds ?? []); // Deduplicates exact target IDs so one addressee rule is not repeated in the prompt.
    const addresses = addressees.map(addresseeId => { // Resolves a separate address policy for each identified person the NPC is speaking to.
      const rule = profile.addressRules.filter(candidate => candidate.addresseeId === addresseeId && candidate.contexts.includes(sceneContext)).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0]; // Selects the highest-priority rule for this exact pair and scene context.
      return { addresseeId, register: rule?.register ?? profile.defaultRegister, firstPerson: rule?.firstPerson ?? profile.firstPerson, secondPerson: rule?.secondPerson ?? profile.secondPerson, addressTerms: rule ? [...rule.addressTerms] : [], forbiddenForms: uniqueVoiceStrings([...profile.forbiddenForms, ...(rule?.forbiddenForms ?? [])]), guidance: rule?.guidance ?? `Use ${profile.displayName}'s established default voice toward this person; do not infer family or workplace address forms without explicit relationship data.` }; // Produces a pair-specific rule or a safe profile-default fallback.
    }); // Ends per-addressee resolution.
    const baseRules = addresses.length ? addresses : [{ addresseeId: '(no explicit addressee)', register: profile.defaultRegister, firstPerson: profile.firstPerson, secondPerson: profile.secondPerson, addressTerms: [], forbiddenForms: [...profile.forbiddenForms], guidance: 'Use the speaker profile without inventing a target-specific relationship.' }]; // Supplies a neutral profile directive even when the speaker is narrating or addressing an unknown audience.
    const lines = [`CHARACTER VOICE LOCK: ${profile.displayName} (${profile.characterId}).`, `SCENE CONTEXT: ${sceneContext}.`, `OUTPUT LANGUAGE: ${selectedLanguage}.`, `LANGUAGES ALLOWED: ${allowedLanguages.join(', ') || profile.defaultLanguage}.`, `LANGUAGES PROHIBITED: ${profile.prohibitedLanguages.join(', ') || 'none explicitly registered'}.`, `VOICE TRAITS: ${profile.styleTraits.join('; ') || 'use only established character voice'}.`, `ALLOWED FILLERS: ${profile.allowedFillers.join(', ') || 'none specifically required'}.`, 'Do not copy another NPC\'s accent, slang, pronouns, or dialect.', 'A character does not acquire a language merely by visiting a region where that language is spoken.', ...baseRules.map(rule => `TO ${rule.addresseeId}: register=${rule.register}; first-person=${rule.firstPerson}; second-person=${rule.secondPerson}; preferred-address=${rule.addressTerms.join(', ') || 'none specified'}; forbidden=${rule.forbiddenForms.join(', ') || 'none'}; ${rule.guidance}`)]; // Builds a compact instruction from structured facts instead of sending the entire voice registry to the model.
    if (input.environmentLanguage && !allowedLanguages.includes(input.environmentLanguage)) lines.push(`LOCATION LANGUAGE NOTE: The environment may use ${input.environmentLanguage}, but ${profile.displayName} must continue using their allowed languages.`); // Adds a local prompt reminder when the current region's language is outside the speaker's competence.
    return { speakerId: profile.characterId, displayName: profile.displayName, sceneContext, register: addresses[0]?.register ?? profile.defaultRegister, selectedLanguage, allowedLanguages, prohibitedLanguages: [...profile.prohibitedLanguages], addresses, prompt: lines.join('\n'), warnings }; // Returns the resolved voice rule and its prompt-ready rendering.
  } // Ends resolve.

  validateOutput(text: string, input: VoiceResolutionInput): VoiceValidationResult { // Checks generated dialogue against configured forbidden forms and a small set of explicit language markers.
    const directive = this.resolve(input); // Reuses the exact same pair/context resolution used to build the generation prompt.
    const profile = this.profiles.get(input.speakerId); // Retrieves the profile so the output validator can inspect curated language restrictions.
    const violations: VoiceViolation[] = []; // Collects detected violations for repair, regeneration, or human review.
    if (!profile) violations.push({ kind: 'missing-profile', matchedText: input.speakerId, explanation: 'This NPC has no curated voice profile; do not borrow another character voice or infer an accent, dialect, or language ability.' }); // Blocks unprofiled speakers until the host registers their language and style facts or explicitly supplies a reviewed default profile.
    if (input.requestedLanguage && !directive.allowedLanguages.includes(input.requestedLanguage)) violations.push({ kind: 'unsupported-language-request', matchedText: input.requestedLanguage, explanation: `${directive.displayName} is not registered as fluent in this requested language; use ${directive.selectedLanguage} instead.`, suggestedReplacement: directive.selectedLanguage }); // Flags a language request that the resolver already rejected.
    const forbidden = uniqueVoiceStrings([...(profile?.forbiddenForms ?? []), ...directive.addresses.flatMap(address => address.forbiddenForms)]); // Combines global and target-specific prohibited forms for this one speaker turn.
    for (const phrase of forbidden) if (containsWholePhrase(text, phrase)) violations.push({ kind: 'forbidden-form', matchedText: phrase, explanation: `The phrase '${phrase}' conflicts with ${directive.displayName}'s registered voice or relationship-specific address rule.` }); // Flags only complete configured words or phrases, not arbitrary substring matches.
    if (profile?.prohibitedLanguages.includes('jv')) for (const phrase of JavaneseMarkers) if (containsWholePhrase(text, phrase)) violations.push({ kind: 'prohibited-language', matchedText: phrase, explanation: `${directive.displayName} is not registered as able to speak Javanese; the character must continue using their allowed languages.` }); // Applies the built-in Javanese marker check when the speaker explicitly cannot speak Javanese.
    return { valid: violations.length === 0, speakerId: input.speakerId, profileKnown: Boolean(profile), violations, limitations: ['Phrase validation is a deterministic guard, not full accent recognition or semantic language identification.', 'Expand the curated prohibited phrase list when the campaign contains additional dialect markers.', 'Run validation on each NPC dialogue segment separately; do not validate a mixed multi-speaker message as one speaker.'] }; // Returns every detected issue and states the boundary of local lexical validation.
  } // Ends validateOutput.

  toJSON(): VoiceStyleSnapshot { // Serializes curated voice profiles for campaign persistence.
    return { version: 1, profiles: this.listProfiles() }; // Returns a detached JSON snapshot of every speaker profile and addressee-specific rule.
  } // Ends toJSON.

  static fromJSON(snapshot: VoiceStyleSnapshot): CharacterVoiceRegistry { // Restores voice profiles using the same validation and copy path as new profiles.
    if (snapshot.version !== 1) throw new Error(`Unsupported voice style snapshot version: ${String(snapshot.version)}`); // Rejects an unknown schema instead of dropping voice constraints.
    const registry = new CharacterVoiceRegistry(); // Creates an empty registry before restoring profiles.
    for (const profile of snapshot.profiles) registry.registerProfile(profile); // Revalidates each persisted profile and restores its nested arrays defensively.
    return registry; // Returns the completed voice registry.
  } // Ends fromJSON.

  private copyProfile(profile: CharacterVoiceProfile): CharacterVoiceProfile { // Creates a detached profile copy for every public read operation.
    return { ...profile, fluentLanguages: [...profile.fluentLanguages], allowedCodeSwitchLanguages: [...profile.allowedCodeSwitchLanguages], prohibitedLanguages: [...profile.prohibitedLanguages], styleTraits: [...profile.styleTraits], allowedFillers: [...profile.allowedFillers], forbiddenForms: [...profile.forbiddenForms], addressRules: profile.addressRules.map(rule => ({ ...rule, contexts: [...rule.contexts], addressTerms: [...rule.addressTerms], forbiddenForms: [...rule.forbiddenForms] })) }; // Copies every mutable nested collection so callers cannot mutate internal voice policy.
  } // Ends copyProfile.
} // Ends CharacterVoiceRegistry.

export function createCoreVoiceRegistry(): CharacterVoiceRegistry { // Seeds only the explicit Satria and Pak Ujang voice facts supplied for this roleplay project.
  const registry = new CharacterVoiceRegistry(); // Creates a standalone registry for the campaign's curated speaker profiles.
  registry.registerProfile({ characterId: 'character:satria-dirgantara', displayName: 'Satria Dirgantara', defaultLanguage: 'id', fluentLanguages: ['id'], allowedCodeSwitchLanguages: [], prohibitedLanguages: [], defaultRegister: 'respectful', firstPerson: 'saya', secondPerson: 'kamu', styleTraits: ['respectful', 'professional', 'trusted and familiar without crude slang'], allowedFillers: [], forbiddenForms: ['gue', 'gua', 'lu', 'lo', 'elo', 'elu'], addressRules: [{ addresseeId: 'character:dhanu', contexts: ['professional', 'public'], register: 'formal', firstPerson: 'saya', secondPerson: 'Pak Dhanu', addressTerms: ['Pak Dhanu'], forbiddenForms: ['gue', 'gua', 'lu', 'lo', 'elo', 'elu'], guidance: 'Satria is Dhanu\'s Chief Legal Officer and trusted employee. He is courteous to Dhanu as CEO; do not use Jakarta street-slang pronouns toward him.', priority: 10 }, { addresseeId: 'character:dhanu', contexts: ['daily', 'private', 'close-friend'], register: 'respectful', firstPerson: 'saya', secondPerson: 'kamu', addressTerms: ['Dhan', 'kamu'], forbiddenForms: ['gue', 'gua', 'lu', 'lo', 'elo', 'elu'], guidance: 'In everyday or relaxed scenes Satria may sound warmer and less formal, but remains respectful. Use saya/kamu or Pak Dhanu naturally; never switch to gue/lu with Dhanu.', priority: 10 }, { addresseeId: 'character:hermawan', contexts: ['professional', 'daily', 'family', 'close-friend', 'public', 'private'], register: 'respectful', firstPerson: 'saya', secondPerson: 'Pak Hermawan', addressTerms: ['Pak Hermawan'], forbiddenForms: ['Papah', 'Papah Hermawan'], guidance: 'Hermawan is the boss of Satria, not his father. Satria must address him as Pak Hermawan, never with the family-only Papah form used by Dhanu, Nadia, or Mami Citra.', priority: 10 }], source: 'user-canon: Satria is Dhanu CEO-level subordinate, Chief Legal Officer, trusted right-hand man, and friend; user explicitly rejects gue/lu toward Dhanu.' }); // Seeds Satria's professional respect and everyday-neutral speech while keeping his relationship-specific forbidden slang explicit.
  registry.registerProfile({ characterId: 'character:pak-ujang', displayName: 'Pak Ujang', defaultLanguage: 'id', fluentLanguages: ['id', 'su'], allowedCodeSwitchLanguages: ['su'], prohibitedLanguages: ['jv'], defaultRegister: 'respectful', firstPerson: 'saya', secondPerson: 'Bapak/Ibu or established address', styleTraits: ['warm', 'Sundanese-influenced Indonesian', 'may naturally mix Indonesian and Sundanese'], allowedFillers: ['punten', 'muhun', 'abdi'], forbiddenForms: [], addressRules: [], source: 'user-canon: Pak Ujang is Sundanese, speaks Indonesian and Sundanese, and cannot speak Javanese.', notes: 'Do not force Sundanese into every sentence. A natural Indonesian sentence with occasional Sundanese is acceptable; never switch him to Javanese just because the scene is in Yogyakarta.' }); // Seeds Pak Ujang with the two user-confirmed languages and an explicit Javanese prohibition.
  return registry; // Returns the ready-to-use speaker registry.
} // Ends createCoreVoiceRegistry.
