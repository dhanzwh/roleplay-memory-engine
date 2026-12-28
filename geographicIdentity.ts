/** v3.8 Geographic Identity: exact country resolution and output validation for source-grounded travel continuity. */ // Explains that this module treats geography as canonical data rather than approximate language similarity.
import { COUNTRY_SEED_ROWS } from './countrySeedData'; // Loads the offline ISO 3166-1 name list so country substitutions can be caught beyond the two example countries.

export type GeographicAliasKind = 'formal-name' | 'short-name' | 'demonym' | 'abbreviation' | 'local-name'; // Identifies why a country phrase is a valid alias without treating similar spellings as synonyms.
export type GeographicResolutionStatus = 'resolved' | 'ambiguous' | 'unresolved'; // Makes uncertain geographic matches explicit instead of choosing a plausible country.
export type GeographicLocationKind = 'region' | 'city' | 'venue' | 'landmark' | 'other'; // Separates sub-country places from country identities.

export interface GeographicAlias { // Defines one explicit country or place alias that has been reviewed or imported from a trusted source.
  value: string; // Stores the exact phrase accepted as an alternative label.
  kind: GeographicAliasKind; // Records whether the phrase is a formal name, short name, demonym, or abbreviation.
  source: string; // Records where the alias came from for auditing and correction.
} // Ends GeographicAlias.

export interface CountryIdentity { // Defines a stable country identity independent of demonyms, spellings, or travel-event descriptions.
  id: string; // Supplies the canonical internal ID, such as country:SE.
  iso2: string; // Stores the two-letter ISO country code for machine-stable comparison.
  canonicalName: string; // Stores the exact preferred country name, such as Sweden.
  aliases: GeographicAlias[]; // Stores explicitly approved names such as Swedish or Swiss.
  source: string; // Identifies the canon, curated registry, or trusted dataset supplying the identity.
} // Ends CountryIdentity.

export interface GeographicLocation { // Defines a city, region, villa, hotel, or landmark anchored to exactly one known country.
  id: string; // Supplies the stable location ID that event memories use instead of fuzzy place names.
  kind: GeographicLocationKind; // Identifies the level or type of the location.
  canonicalName: string; // Stores the preferred place name shown to the roleplay model.
  countryId: string; // Requires one canonical country identity for every registered sub-country location.
  parentId?: string; // Optionally links the location to a canonical region, city, or administrative parent.
  aliases: GeographicAlias[]; // Stores explicit alternate names without fuzzy cross-country matching.
  source: string; // Records the source supporting the place-to-country mapping.
} // Ends GeographicLocation.

export interface GeographicCandidate { // Explains one exact country match found in source or generated text.
  countryId: string; // Identifies the canonical country represented by the phrase.
  canonicalName: string; // Provides the standard country name for prompt grounding.
  iso2: string; // Provides the stable country code for application logic.
  matchedText: string; // Preserves the exact phrase found in the source or generated text.
  aliasKind: GeographicAliasKind | 'canonical-name'; // Explains whether the phrase was a canonical name or an explicit alias.
} // Ends GeographicCandidate.

export interface GeographicResolution { // Defines a conservative result for resolving country mentions.
  status: GeographicResolutionStatus; // Reports whether a unique country was found.
  input: string; // Preserves the exact input phrase for diagnostics.
  candidates: GeographicCandidate[]; // Lists every exact candidate without silently selecting a tied identity.
  countryId?: string; // Exists only when one unique country is resolved.
} // Ends GeographicResolution.

export interface GeographicOutputMismatch { // Describes a country in generated text that conflicts with the source-backed geographic lock.
  countryId: string; // Identifies the unexpected country mentioned by the generated response.
  canonicalName: string; // Provides the correct country label for a repair prompt.
  matchedText: string; // Preserves the exact generated phrase that triggered validation.
  expectedCountryIds: string[]; // Lists the country IDs that the grounding context establishes as correct.
  reason: string; // Explains why the country mention is unexpected in this generation scope.
} // Ends GeographicOutputMismatch.

export interface GeographicOutputValidation { // Returns a machine-readable validation result for the host's response-generation pipeline.
  valid: boolean; // Indicates whether the generated text respects the supplied country lock.
  mentionedCountries: GeographicCandidate[]; // Lists every exact country mention detected in generated text.
  mismatches: GeographicOutputMismatch[]; // Lists unexpected countries that should trigger correction or regeneration.
} // Ends GeographicOutputValidation.

export interface GeographicRegistrySnapshot { // Defines the JSON snapshot for country and sub-country location identities.
  version: 1; // Identifies the registry schema for safe persistence and future migrations.
  countries: CountryIdentity[]; // Stores canonical countries and their explicit aliases.
  locations: GeographicLocation[]; // Stores cities, regions, venues, and landmarks with exact country links.
} // Ends GeographicRegistrySnapshot.

const normalizeGeo = (value: string): string => value.normalize('NFKC').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' '); // Normalizes case, accents, and punctuation while deliberately avoiding stemming, fuzzy spelling, or phonetic substitution.
const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // Escapes curated phrases before matching them as complete text spans.
const uniqueGeoStrings = (values: string[]): string[] => [...new Set(values.filter(Boolean))]; // Deduplicates stable IDs without changing their identity.

function phraseMatches(text: string, phrase: string): boolean { // Checks a complete Unicode-aware phrase so 'Sweden' cannot match an unrelated word fragment.
  const normalizedText = normalizeGeo(text); // Normalizes the text using the same exact rules as country aliases.
  const normalizedPhrase = normalizeGeo(phrase); // Normalizes the approved canonical or alias phrase.
  if (!normalizedText || !normalizedPhrase) return false; // Rejects empty phrases rather than accidentally matching all text.
  const escaped = escapeRegex(normalizedPhrase); // Protects punctuation in place names and formal country names.
  return new RegExp(`(?:^|\\s)${escaped}(?=$|\\s)`, 'u').test(normalizedText); // Requires phrase boundaries and performs no fuzzy or approximate match.
} // Ends phraseMatches.

export class GeographicIdentityRegistry { // Owns canonical country and place identities used by episode retrieval and generated-output checks.
  private countries = new Map<string, CountryIdentity>(); // Stores each country by stable ID rather than its display name.
  private locations = new Map<string, GeographicLocation>(); // Stores every sub-country location under a canonical location ID.

  registerCountry(input: CountryIdentity): CountryIdentity { // Adds one country using strict ID, ISO-code, name, and alias validation.
    if (!input.id.trim() || !input.canonicalName.trim() || !input.source.trim()) throw new Error('A country requires a stable ID, canonical name, and source.'); // Rejects identities without auditable provenance.
    if (!/^[A-Z]{2}$/.test(input.iso2)) throw new Error('Country iso2 must be a two-letter uppercase code.'); // Validates the stable two-letter country code format.
    const idCollision = [...this.countries.values()].find(country => country.iso2 === input.iso2 && country.id !== input.id); // Detects a country-code collision before changing registry state.
    if (idCollision) throw new Error(`ISO country code ${input.iso2} is already assigned to ${idCollision.id}.`); // Prevents one ISO code from silently referring to two countries.
    const normalizedAliases = new Set<string>(); // Tracks normalized aliases so one country cannot contain duplicate or self-conflicting phrases.
    for (const alias of input.aliases) { const normalized = normalizeGeo(alias.value); if (!normalized || normalized === normalizeGeo(input.canonicalName) || normalizedAliases.has(normalized)) throw new Error(`Invalid or duplicate country alias for ${input.id}: ${alias.value}`); normalizedAliases.add(normalized); } // Validates each explicit alias before registration.
    const record: CountryIdentity = { ...input, aliases: input.aliases.map(alias => ({ ...alias })) }; // Copies caller-owned alias objects to protect the registry from external mutation.
    this.countries.set(record.id, record); // Stores the canonical country under its stable ID.
    return this.copyCountry(record); // Returns a detached country object to the caller.
  } // Ends registerCountry.

  registerLocation(input: GeographicLocation): GeographicLocation { // Registers one city, region, venue, or landmark with a mandatory canonical country.
    if (!input.id.trim() || !input.canonicalName.trim() || !input.source.trim()) throw new Error('A geographic location requires an ID, canonical name, and source.'); // Rejects locations that cannot be audited or safely linked to events.
    if (!this.countries.has(input.countryId)) throw new Error(`Unknown country ID for geographic location ${input.id}: ${input.countryId}`); // Prevents a city or venue from being attached to an unregistered country.
    if (input.parentId && !this.locations.has(input.parentId)) throw new Error(`Unknown parent location ID for ${input.id}: ${input.parentId}`); // Requires parent geography to be registered before a child place.
    const record: GeographicLocation = { ...input, aliases: input.aliases.map(alias => ({ ...alias })) }; // Copies aliases and preserves the explicit country relationship.
    this.locations.set(record.id, record); // Stores the sub-country location by its canonical ID.
    return this.copyLocation(record); // Returns a detached place object for safe application use.
  } // Ends registerLocation.

  getCountry(countryId: string): CountryIdentity | undefined { // Retrieves one canonical country by stable ID.
    const record = this.countries.get(countryId); // Looks up the country without interpreting its display name.
    return record ? this.copyCountry(record) : undefined; // Returns a detached country or undefined for an unknown ID.
  } // Ends getCountry.

  getLocation(locationId: string): GeographicLocation | undefined { // Retrieves one registered region, city, venue, or landmark.
    const record = this.locations.get(locationId); // Looks up the exact location ID stored on an episodic event.
    return record ? this.copyLocation(record) : undefined; // Returns a detached location or undefined when the app has not registered it.
  } // Ends getLocation.

  forEachLocation(visitor: (locationId: string) => void): void { // Visits stable place IDs without allocating a serialized registry snapshot or cloning location records.
    for (const locationId of this.locations.keys()) visitor(locationId); // Exposes only immutable string identifiers; callers must use getLocation for a detached record.
  } // Ends forEachLocation.

  expandLocationDescendants(anchorLocationIds: string[]): string[] { // Expands an exact query location into its registered child locations, such as Bali into a villa registered inside Bali.
    const anchors = new Set(uniqueGeoStrings(anchorLocationIds)); // Deduplicates the explicitly mentioned canonical region, city, venue, or landmark IDs.
    if (!anchors.size) return []; // Returns no place constraint when the query contains no registered location phrase.
    const included = new Set<string>(anchors); // Keeps each exact query location in the allowed location set.
    for (const location of this.locations.values()) { // Checks registered locations to determine whether they belong below any query anchor.
      let current: GeographicLocation | undefined = location; // Starts the ancestry walk at the candidate location itself.
      while (current) { if (anchors.has(current.id)) { included.add(location.id); break; } current = current.parentId ? this.locations.get(current.parentId) : undefined; } // Includes a child venue or city only when its registered parent chain reaches an exact query location.
    } // Ends the registered descendant scan.
    return [...included]; // Returns canonical IDs for exact locations and their trusted descendants without fuzzy place-name matching.
  } // Ends expandLocationDescendants.

  listCountries(): CountryIdentity[] { // Lists every registered country for prompt construction, diagnostics, or UI review.
    return [...this.countries.values()].map(country => this.copyCountry(country)); // Returns detached country records to avoid exposing the internal map.
  } // Ends listCountries.

  resolveCountryMention(input: string): GeographicResolution { // Resolves one phrase by exact canonical name or explicitly registered alias only.
    const normalized = normalizeGeo(input); // Normalizes the input before exact equality comparison.
    if (!normalized) return { status: 'unresolved', input, candidates: [] }; // Returns unresolved for empty or punctuation-only input.
    const candidates: GeographicCandidate[] = []; // Collects every exact canonical-name or alias match.
    for (const country of this.countries.values()) { // Checks each registered country without using fuzzy similarity.
      if (normalizeGeo(country.canonicalName) === normalized) candidates.push({ countryId: country.id, canonicalName: country.canonicalName, iso2: country.iso2, matchedText: input, aliasKind: 'canonical-name' }); // Adds exact canonical-name matches.
      for (const alias of country.aliases) if (normalizeGeo(alias.value) === normalized) candidates.push({ countryId: country.id, canonicalName: country.canonicalName, iso2: country.iso2, matchedText: input, aliasKind: alias.kind }); // Adds only explicitly registered aliases.
    } // Ends the canonical-country scan.
    const unique = [...new Map(candidates.map(candidate => [`${candidate.countryId}:${candidate.matchedText}`, candidate])).values()]; // Removes duplicate match paths while preserving distinct country IDs.
    if (!unique.length) return { status: 'unresolved', input, candidates: [] }; // Refuses to guess a country from similar spelling or sound.
    const uniqueIds = uniqueGeoStrings(unique.map(candidate => candidate.countryId)); // Counts distinct countries represented by the exact phrase.
    if (uniqueIds.length > 1) return { status: 'ambiguous', input, candidates: unique }; // Keeps a colliding alias ambiguous instead of choosing one country.
    return { status: 'resolved', input, candidates: unique, countryId: uniqueIds[0] }; // Returns the sole exact country identity.
  } // Ends resolveCountryMention.

  findCountryMentions(text: string): GeographicCandidate[] { // Finds every registered country phrase in a larger source or generated response.
    const mentions: GeographicCandidate[] = []; // Collects each exact country phrase and its canonical identity.
    for (const country of this.countries.values()) { // Searches all registered countries independently.
      const phrases: { value: string; kind: GeographicAliasKind | 'canonical-name' }[] = [{ value: country.canonicalName, kind: 'canonical-name' }, ...country.aliases.map(alias => ({ value: alias.value, kind: alias.kind }))]; // Builds the exact match phrases belonging to the country.
      for (const phrase of phrases) if (phraseMatches(text, phrase.value)) mentions.push({ countryId: country.id, canonicalName: country.canonicalName, iso2: country.iso2, matchedText: phrase.value, aliasKind: phrase.kind }); // Records only complete canonical-name or explicit-alias occurrences.
    } // Ends the country and alias scan.
    return [...new Map(mentions.map(mention => [`${mention.countryId}:${normalizeGeo(mention.matchedText)}`, mention])).values()]; // Deduplicates aliases that identify the same country without merging different countries.
  } // Ends findCountryMentions.

  findLocationMention(text: string): GeographicLocation[] { // Finds a registered place by complete canonical name or explicit alias.
    const matches: GeographicLocation[] = []; // Collects exact sub-country location mentions.
    for (const location of this.locations.values()) { // Checks each registered location independently from country-name matching.
      const phrases = [location.canonicalName, ...location.aliases.map(alias => alias.value)]; // Builds only reviewed location phrases.
      if (phrases.some(phrase => phraseMatches(text, phrase))) matches.push(this.copyLocation(location)); // Adds the location only when one complete phrase occurs in the source text.
    } // Ends the registered-location scan.
    return matches; // Returns all exact location matches so ambiguity can be handled by the caller.
  } // Ends findLocationMention.

  validateLocationCountry(locationId: string, expectedCountryId: string): { valid: boolean; actualCountryId?: string; explanation: string } { // Checks that an event's place ID belongs to the expected canonical country.
    const location = this.locations.get(locationId); // Looks up the exact registered venue, city, or region.
    if (!location) return { valid: false, explanation: `Location ${locationId} is not registered; register its country before using it as a verified geographic anchor.` }; // Fails closed when the location-to-country relationship has not been established.
    if (location.countryId !== expectedCountryId) return { valid: false, actualCountryId: location.countryId, explanation: `Location ${locationId} belongs to ${location.countryId}, not ${expectedCountryId}.` }; // Blocks a mismatched country assignment.
    return { valid: true, actualCountryId: location.countryId, explanation: 'The location and expected country IDs agree.' }; // Confirms the exact registered hierarchy.
  } // Ends validateLocationCountry.

  validateGeneratedText(text: string, expectedCountryIds: string[], allowedAdditionalCountryIds: string[] = []): GeographicOutputValidation { // Checks an LLM response against source-backed country anchors before the response is shown to the user.
    const expected = uniqueGeoStrings(expectedCountryIds); // Deduplicates canonical country IDs supplied by the retrieved source context.
    const allowed = new Set([...expected, ...uniqueGeoStrings(allowedAdditionalCountryIds)]); // Allows explicitly requested comparison countries while keeping unrequested substitutions blocked.
    const mentionedCountries = this.findCountryMentions(text); // Resolves only exact canonical country names and registered aliases in the generated answer.
    const mismatches = mentionedCountries.filter(mention => !allowed.has(mention.countryId)).map(mention => ({ countryId: mention.countryId, canonicalName: mention.canonicalName, matchedText: mention.matchedText, expectedCountryIds: expected, reason: `Generated text mentions ${mention.canonicalName}, but the active source-grounded country set does not allow that country.` })); // Creates one actionable mismatch for each unapproved country mention.
    return { valid: mismatches.length === 0, mentionedCountries, mismatches }; // Returns a hard validation result that the host can use to repair or reject the draft.
  } // Ends validateGeneratedText.

  renderCountryLock(countryIds: string[]): string { // Produces a compact generation instruction from exact country IDs without flooding the prompt with the entire country registry.
    const countries = uniqueGeoStrings(countryIds).map(id => this.countries.get(id)).filter((country): country is CountryIdentity => Boolean(country)); // Resolves only registered countries and ignores unknown IDs rather than inventing display names.
    if (!countries.length) return ''; // Returns no geographic lock when the retrieved context has no verified country identity.
    const exactNames = countries.map(country => `${country.canonicalName} (${country.id}, ISO ${country.iso2})`); // Builds a canonical country list that avoids ambiguous demonyms.
    const allowedIds = new Set(countries.map(country => country.id)); // Tracks explicitly allowed countries so comparisons requested by the user remain valid.
    const knownConfusionPairs: [string, string][] = [['country:SE', 'country:CH'], ['country:AT', 'country:AU'], ['country:SK', 'country:SI'], ['country:NE', 'country:NG']]; // Lists a small curated set of commonly confused country identities instead of injecting every country name.
    const confusionWarnings = knownConfusionPairs.filter(([firstId, secondId]) => allowedIds.has(firstId) !== allowedIds.has(secondId)).map(([firstId, secondId]) => { const intendedId = allowedIds.has(firstId) ? firstId : secondId; const alternativeId = allowedIds.has(firstId) ? secondId : firstId; const intended = this.countries.get(intendedId); const alternative = this.countries.get(alternativeId); return intended && alternative ? `${alternative.canonicalName} (${alternative.iso2}) is a different country from ${intended.canonicalName} (${intended.iso2}) and must not be substituted.` : ''; }).filter(Boolean); // Adds a short explicit warning only when one member of a known confusion pair is allowed and the other is not.
    return [`GEOGRAPHIC IDENTITY LOCK: The active destination/country is ${exactNames.join(', ')}.`, 'Treat each country ID as a distinct real-world identity; do not substitute or infer another country.', ...confusionWarnings, 'If the source does not establish a country, state that it is unknown instead of guessing.'].join(' '); // Returns a concise grounding rule whose token cost stays small as the country registry grows.
  } // Ends renderCountryLock.

  toJSON(): GeographicRegistrySnapshot { // Serializes country and place identities without embedding any raw lorebook content.
    return { version: 1, countries: [...this.countries.values()].map(country => this.copyCountry(country)), locations: [...this.locations.values()].map(location => this.copyLocation(location)) }; // Returns detached JSON-compatible registry records.
  } // Ends toJSON.

  static fromJSON(snapshot: GeographicRegistrySnapshot): GeographicIdentityRegistry { // Restores country and place records in parent-before-child order through validated registration methods.
    if (snapshot.version !== 1) throw new Error(`Unsupported geographic registry snapshot version: ${String(snapshot.version)}`); // Rejects unknown registry schemas rather than silently dropping identity data.
    const registry = new GeographicIdentityRegistry(); // Creates an empty registry before loading its canonical entities.
    for (const country of snapshot.countries) registry.registerCountry(country); // Restores all countries before any location refers to them.
    const pending = [...snapshot.locations]; // Copies locations because parent dependencies may require more than one registration pass.
    while (pending.length) { const before = pending.length; for (let index = pending.length - 1; index >= 0; index--) { const location = pending[index]; if (!location.parentId || registry.locations.has(location.parentId)) { registry.registerLocation(location); pending.splice(index, 1); } } if (pending.length === before) throw new Error(`Geographic locations contain missing or cyclic parents: ${pending.map(location => location.id).join(', ')}`); } // Restores parent locations before children and detects broken hierarchies instead of silently accepting them.
    return registry; // Returns the fully validated canonical geography registry.
  } // Ends fromJSON.

  private copyCountry(country: CountryIdentity): CountryIdentity { // Creates a detached country record and alias list.
    return { ...country, aliases: country.aliases.map(alias => ({ ...alias })) }; // Prevents external code from mutating registry-owned aliases.
  } // Ends copyCountry.

  private copyLocation(location: GeographicLocation): GeographicLocation { // Creates a detached location record and alias list.
    return { ...location, aliases: location.aliases.map(alias => ({ ...alias })) }; // Prevents external code from mutating the registered place hierarchy.
  } // Ends copyLocation.
} // Ends GeographicIdentityRegistry.

export function createCoreGeographyRegistry(): GeographicIdentityRegistry { // Creates a complete offline country registry plus the user's supplied Bali/Uluwatu example location.
  const registry = new GeographicIdentityRegistry(); // Creates an empty extensible registry before loading canonical country identities.
  for (const row of COUNTRY_SEED_ROWS) { // Loads each ISO country/territory row without network access or model inference.
    const [iso2, canonicalName, formalName, rawDemonyms] = row.split('|'); // Reads the country code, preferred name, optional formal name, and reviewed demonym aliases.
    const aliases: GeographicAlias[] = []; // Starts the explicit alias list for this one country.
    if (formalName) aliases.push({ value: formalName, kind: 'formal-name', source: 'ISO 3166-1 official country name' }); // Adds the official name only when it differs from the preferred display name.
    for (const demonym of (rawDemonyms ?? '').split(';').filter(Boolean)) aliases.push({ value: demonym, kind: 'demonym', source: 'v3.8 reviewed demonym seed' }); // Adds only reviewed demonyms and deliberately avoids guessing demonyms for every country.
    registry.registerCountry({ id: `country:${iso2}`, iso2, canonicalName, aliases, source: 'ISO 3166-1 country and territory name seed' }); // Registers the stable country identity and its exact canonical aliases.
  } // Ends the offline country-list import.
  registry.registerLocation({ id: 'location:region:bali', kind: 'region', canonicalName: 'Bali', countryId: 'country:ID', aliases: [], source: 'user-provided geographic example in v3.8 request' }); // Registers Bali as a region inside Indonesia for exact event-country validation.
  registry.registerLocation({ id: 'location:venue:uluwatu-sixth-sense-villa', kind: 'venue', canonicalName: 'Uluwatu Sixth Sense Villa', countryId: 'country:ID', parentId: 'location:region:bali', aliases: [], source: 'user-provided geographic example in v3.8 request' }); // Registers the user's supplied venue wording without claiming a different official hotel name.
  return registry; // Returns the complete offline registry ready for additional fictional countries or local places.
} // Ends createCoreGeographyRegistry.
