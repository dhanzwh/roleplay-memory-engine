import { createDhanuV34Canon, EntityIdentityRegistry, restoreEntityResolution, serializeDhanuV34Canon, SpeakerAddressBook } from './entityResolution'; // Imports the identity and speaker-specific address engines.
import { createDhanuFamilyCanon } from './familyRelationships'; // Imports the separate family graph so family truth does not leak through generic social context.

function assert(ok: unknown, message: string): asserts ok { // Defines a standalone assertion helper for deterministic regression tests.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops the test suite immediately when an expected invariant fails.
} // Ends assert.

const canon = createDhanuV34Canon(); // Builds the explicit Dhanu, Hermawan, Satria, and Siska scenario.
const satriaMention = canon.identities.resolveMention('Mas Satria', { expectedKind: 'person' }); // Resolves the social honorific plus the explicit short name to Satria's canonical identity.
assert(satriaMention.status === 'resolved' && satriaMention.entityId === 'character:satria-dirgantara', 'Mas Satria resolves to Satria Dirgantara without creating a family relation'); // Confirms an honorific helps locate a person but does not create kinship.
const hermawanMention = canon.identities.resolveMention('Pak Hermawan', { expectedKind: 'person' }); // Resolves the professional honorific plus canonical name to Hermawan.
assert(hermawanMention.status === 'resolved' && hermawanMention.entityId === 'character:hermawan', 'Pak Hermawan resolves to Hermawan'); // Confirms professional forms of address can resolve the named person.
const hermawanFullName = canon.identities.resolveMention('Hermawan Sutanto'); // Resolves Hermawan's full-name alias to the canonical identity.
assert(hermawanFullName.status === 'resolved' && hermawanFullName.entityId === 'character:hermawan', 'Hermawan Sutanto resolves to the same Hermawan identity'); // Prevents duplicate identity records for the full name and short name.
const mamiCitraMention = canon.identities.resolveMention('Mami Citra'); // Resolves the family-name form used for Citra.
assert(mamiCitraMention.status === 'resolved' && mamiCitraMention.entityId === 'character:citra', 'Mami Citra resolves to Citra rather than creating a second person'); // Keeps both display forms attached to one canonical identity.
const barePapahMention = canon.identities.resolveMention('Papah', { expectedKind: 'person' }); // Attempts a global identity lookup for the familial address term without speaker context.
assert(barePapahMention.status === 'unresolved', 'Papah is not a global alias for Hermawan'); // Confirms a speaker-specific term is never promoted into a global person alias.
const dhanuPapah = canon.addressing.resolveTarget('character:dhanu', 'Papah'); // Resolves Dhanu's own familial address term through his exact speaker-target rules.
assert(dhanuPapah.status === 'resolved' && dhanuPapah.targetIds[0] === 'character:hermawan', 'Dhanu Papah resolves to Hermawan only in Dhanu speech'); // Confirms the address term is scoped to Dhanu.
assert(dhanuPapah.assessment?.status === 'allowed', 'Dhanu may use the explicitly allowed short form Papah'); // Confirms the short form is permitted for Dhanu.
const dhanuFullPapah = canon.addressing.assessUse('character:dhanu', 'character:hermawan', 'Papah Hermawan'); // Checks Dhanu's full preferred family address.
assert(dhanuFullPapah.status === 'preferred', 'Papah Hermawan is Dhanu preferred form for Hermawan'); // Confirms the full address is the preferred term for this pair.
const nadiaPapah = canon.addressing.resolveTarget('character:nadia', 'Papah'); // Resolves Nadia's own daughter-to-father address.
assert(nadiaPapah.status === 'resolved' && nadiaPapah.targetIds[0] === 'character:hermawan', 'Nadia may call her father Papah without creating a global alias'); // Confirms Nadia has her own explicit speaker-target route to Hermawan.
assert(nadiaPapah.assessment?.status === 'preferred', 'Papah is Nadia preferred address for her father'); // Confirms Nadia's own preferred form is accepted.
const citraPapah = canon.addressing.resolveTarget('character:citra', 'Papah'); // Resolves Mami Citra's affectionate address for her husband.
assert(citraPapah.status === 'resolved' && citraPapah.targetIds[0] === 'character:hermawan', 'Mami Citra may call her husband Papah as affectionate family language'); // Confirms Citra's address is scoped to her own speech toward Hermawan.
assert(citraPapah.assessment?.status === 'preferred', 'Papah is Mami Citra preferred affectionate address for Hermawan'); // Confirms the wife-to-husband family address is preferred.
const satriaPak = canon.addressing.resolveTarget('character:satria-dirgantara', 'Pak Hermawan'); // Resolves Satria's professional address for his boss.
assert(satriaPak.status === 'resolved' && satriaPak.targetIds[0] === 'character:hermawan', 'Satria Pak Hermawan resolves to Hermawan'); // Confirms Satria's professional address maps to the correct target.
assert(satriaPak.assessment?.status === 'preferred', 'Pak Hermawan is Satria preferred form for Hermawan'); // Confirms Satria's professional form is preferred.
const satriaPapah = canon.addressing.resolveTarget('character:satria-dirgantara', 'Papah'); // Tests the same familial word from a different speaker.
assert(satriaPapah.status === 'resolved' && satriaPapah.targetIds[0] === 'character:hermawan', 'Satria Papah still identifies Hermawan for correction purposes'); // Allows the system to identify the intended target while detecting the wrong form.
assert(satriaPapah.assessment?.status === 'forbidden', 'Papah is forbidden for Satria when addressing Hermawan'); // Confirms the model cannot borrow Dhanu's familial address.
assert(satriaPapah.assessment?.preferredTerm === 'Pak Hermawan', 'A forbidden Satria address returns the correct replacement'); // Supplies the exact correction required by the speaker-target policy.
const unknownSpeakerPapah = canon.addressing.resolveTarget('character:siska', 'Papah'); // Tests an NPC that has no explicit Papah address policy.
assert(unknownSpeakerPapah.status === 'unresolved', 'An unconfigured NPC cannot inherit Dhanu Papah alias'); // Ensures address policies are not shared by default.
const satriaPolicy = canon.addressing.renderForSpeaker('character:satria-dirgantara'); // Renders only Satria's pair-specific addressing instructions.
assert(satriaPolicy.includes('Pak Hermawan'), 'Satria prompt context contains Pak Hermawan'); // Confirms the correct professional form reaches Satria's prompt.
assert(satriaPolicy.includes('forbidden terms: "Papah", "Papah Hermawan"'), 'Satria prompt context explicitly blocks Dhanu family terms'); // Confirms the known wrong address is directly guarded against.
assert(!satriaPolicy.includes('preferred term: "Papah Hermawan"'), 'Satria prompt context does not inherit Dhanu preferred family address'); // Confirms Dhanu's preferred term is not leaked as Satria's default.
const dhanuPolicy = canon.addressing.renderForSpeaker('character:dhanu'); // Renders only Dhanu's personal address rules.
assert(dhanuPolicy.includes('preferred term: "Papah Hermawan"'), 'Dhanu prompt context contains his own familial address'); // Confirms Dhanu's permitted family speech remains intact.
const nadiaPolicy = canon.addressing.renderForSpeaker('character:nadia'); // Renders only Nadia's own forms of address.
assert(nadiaPolicy.includes('preferred term: "Papah"'), 'Nadia prompt context contains her daughter-to-father Papah address'); // Confirms the daughter-specific rule reaches Nadia's prompt.
const citraPolicy = canon.addressing.renderForSpeaker('character:citra'); // Renders only Mami Citra's own forms of address.
assert(citraPolicy.includes('affectionate family-language address'), 'Citra prompt context explains Papah as affectionate family language'); // Preserves the intended meaning of Citra's Papah usage.
const scenePolicy = canon.addressing.renderForSpeakers(['character:dhanu', 'character:satria-dirgantara']); // Builds separate policy sections when both characters may speak in one scene.
assert(scenePolicy.includes('SPEAKER ADDRESS POLICY (character:dhanu):') && scenePolicy.includes('SPEAKER ADDRESS POLICY (character:satria-dirgantara):'), 'Multi-speaker prompt keeps each speaker policy separately labelled'); // Confirms a mixed-NPC scene can carry distinct speaking rules.
assert(canon.socialGraph.hasRelation('character:satria-dirgantara', 'REPORTS_TO', 'character:hermawan'), 'Hermawan is explicitly stored as Satria boss'); // Confirms the professional hierarchy comes from user canon rather than inference.
const familyCanon = createDhanuFamilyCanon(); // Loads the central family graph separately from the social-address graph.
assert(familyCanon.has('character:hermawan', 'BIOLOGICAL_PARENT_OF', 'character:nadia'), 'Hermawan is explicitly Nadia biological father'); // Confirms family identity is stored as a relationship rather than inferred from Papah.
assert(familyCanon.has('character:citra', 'BIOLOGICAL_PARENT_OF', 'character:nadia'), 'Citra is explicitly Nadia biological mother'); // Confirms Citra's maternal role remains separate from her spouse address.
assert(familyCanon.has('character:citra', 'SPOUSE_OF', 'character:hermawan'), 'Citra is explicitly Hermawan wife'); // Confirms Papah does not falsely make Hermawan Citra's father.
assert(!familyCanon.has('character:citra', 'BIOLOGICAL_PARENT_OF', 'character:hermawan'), 'Citra Papah address does not create a false parent-child relation with Hermawan'); // Confirms the affectionate spouse address stays separate from biological kinship.
assert(familyCanon.has('character:hermawan', 'PARENT_IN_LAW_OF', 'character:dhanu'), 'Hermawan is Dhanu father-in-law through Nadia'); // Confirms the in-law edge is derived from Nadia's explicit parentage and marriage.
assert(!familyCanon.has('character:hermawan', 'BIOLOGICAL_PARENT_OF', 'character:dhanu'), 'Hermawan is not converted into Dhanu biological father'); // Prevents the model from confusing a father-in-law with a real parent.
assert(familyCanon.renderForCharacter('character:satria-dirgantara') === '', 'Satria does not receive family facts merely because Hermawan is his boss'); // Keeps unrelated NPC family knowledge out of Satria's family prompt context.
const satriaSocialContext = canon.socialGraph.renderForCharacter('character:satria-dirgantara'); // Renders Satria's generic social graph without the speaker-specific address book.
assert(!satriaSocialContext.includes('Papah'), 'Family Papah vocabulary is not leaked through generic social context'); // Requires the address policy to be injected only through the current-speaker address book.
const snapshot = serializeDhanuV34Canon(canon); // Serializes canonical identities and speaker-address policies for persistence.
const restored = restoreEntityResolution(snapshot); // Restores those stores through their validation-aware constructors.
assert(restored.addressing.assessUse('character:satria-dirgantara', 'character:hermawan', 'Papah').status === 'forbidden', 'Persistence preserves Satria forbidden address'); // Confirms the no-transfer rule survives save and reload.
assert(restored.identities.resolveMention('Mas Satria').entityId === 'character:satria-dirgantara', 'Persistence preserves honorific-aware identity resolution'); // Confirms identity resolution survives save and reload.
const collisionRegistry = new EntityIdentityRegistry(); // Creates a separate registry to test shared aliases without contaminating the seeded canon.
collisionRegistry.register({ id: 'person:one', canonicalName: 'Person One', kind: 'person', aliases: [{ value: 'Alex', kind: 'nickname', source: 'test:one' }], source: 'test:one', confidence: 1 }); // Registers the first entity with a shared nickname.
collisionRegistry.register({ id: 'person:two', canonicalName: 'Person Two', kind: 'person', aliases: [{ value: 'Alex', kind: 'nickname', source: 'test:two' }], source: 'test:two', confidence: 1 }); // Registers a second entity with the same nickname to create a genuine ambiguity.
assert(collisionRegistry.resolveMention('Alex').status === 'ambiguous', 'Shared aliases remain ambiguous instead of selecting an arbitrary person'); // Confirms the resolver refuses unsafe identity guesses.
const addressCollisionBook = new SpeakerAddressBook(); // Creates an isolated address book for same-speaker target ambiguity testing.
addressCollisionBook.addRule({ speakerId: 'speaker:x', targetId: 'person:a', preferredTerm: 'Kak', allowedTerms: [], forbiddenTerms: [], relationshipContext: 'test relation A', source: 'test:address-a' }); // Registers one target reached by a generic test address.
addressCollisionBook.addRule({ speakerId: 'speaker:x', targetId: 'person:b', preferredTerm: 'Kak', allowedTerms: [], forbiddenTerms: [], relationshipContext: 'test relation B', source: 'test:address-b' }); // Registers a second target with the same address for the same speaker.
assert(addressCollisionBook.resolveTarget('speaker:x', 'Kak').status === 'ambiguous', 'One speaker using the same address for multiple targets remains ambiguous'); // Confirms the address resolver does not guess which person is intended.
console.log('All v3.4 entity resolution and speaker-specific addressing tests passed.'); // Reports successful completion of this standalone regression suite.
