import { CharacterMindEngine } from './characterMind'; // Imports the character-specific mind store for testing.
import { classifyAddressTerm, createDhanuSocialCanon, SocialRelationshipGraph } from './socialRelations'; // Imports address classification and the seeded social graph.

function assert(ok: unknown, message: string): asserts ok { // Defines a small assertion helper for standalone tests.
  if (!ok) throw new Error(`FAIL: ${message}`); // Stops the suite immediately when an expectation fails.
} // Ends assert.

const social = createDhanuSocialCanon(); // Creates the explicit Dhanu, Satria, and Siska social canon.
assert(social.hasRelation('character:dhanu', 'FRIEND_OF', 'character:satria-dirgantara'), 'Satria is Dhanu friend'); // Confirms their friendship is explicit.
assert(social.hasRelation('character:satria-dirgantara', 'WORKS_AS', 'role:chief-legal-officer'), 'Satria is CLO'); // Confirms Satria's professional role.
assert(social.hasRelation('character:satria-dirgantara', 'TRUSTED_AIDE_OF', 'character:dhanu'), 'Satria is Dhanu trusted right-hand man'); // Confirms the trusted aide relation.
assert(social.hasRelation('character:satria-dirgantara', 'OLDER_SIBLING_OF', 'character:siska'), 'Satria is Siska older brother'); // Confirms the older-sibling direction.
assert(social.hasRelation('character:dhanu', 'FRIEND_OF', 'character:siska'), 'Siska is Dhanu college friend'); // Confirms Siska's friendship with Dhanu.
assert(social.hasRelation('character:dhanu', 'NOT_BIOLOGICAL_SIBLING_OF', 'character:satria-dirgantara'), 'Satria is explicitly not Dhanu biological brother'); // Confirms the negative kinship guard.
assert(!social.hasBiologicalSiblingRelation('character:dhanu', 'character:satria-dirgantara'), 'friendship and Mas address do not create a biological sibling relation'); // Confirms no sibling edge is inferred from social language.
assert(classifyAddressTerm('Mas Satria') === 'kinship-word-used-as-address', 'Mas is classified as an address term'); // Confirms the Indonesian address word is recognized linguistically.
const address = social.addressUsesBetween('character:dhanu', 'character:satria-dirgantara')[0]; // Retrieves the recorded Mas Satria address usage.
assert(address?.impliesKinship === false, 'address record explicitly cannot imply kinship'); // Confirms the address record carries a hard non-inference flag.
assert(social.renderForCharacter('character:dhanu').includes('NOT evidence of biological'), 'prompt context warns against honorific-to-kinship inference'); // Confirms generated context contains the explicit guardrail.
assert(social.renderForCharacter('character:dhanu').includes('role:chief-legal-officer'), 'Dhanu context includes Satria professional role'); // Confirms the one-hop social context includes relevant details about Dhanu direct contacts.
assert(social.renderForCharacter('character:dhanu').includes('OLDER_SIBLING_OF'), 'Dhanu context includes Satria and Siska sibling relation'); // Confirms the context preserves Satria sibling relation without transferring it to Dhanu.
const socialCopy = SocialRelationshipGraph.fromJSON(social.toJSON()); // Round-trips social relationships and address uses through JSON.
assert(!socialCopy.hasBiologicalSiblingRelation('character:dhanu', 'character:satria-dirgantara'), 'social persistence preserves the non-kinship distinction'); // Confirms the key distinction survives save and load.

const mind = new CharacterMindEngine(); // Creates isolated subjective state storage for multiple characters.
mind.addRecord({ id: 'mind:dhanu:trusts-satria', characterId: 'character:dhanu', kind: 'belief', content: 'Dhanu believes Satria is dependable.', aboutEntityIds: ['character:satria-dirgantara'], source: 'event:company-meeting', sourceEventId: 'event:company-meeting', confidence: 0.9 }); // Records Dhanu's subjective belief with event provenance.
mind.addRecord({ id: 'mind:siska:trusts-satria', characterId: 'character:siska', kind: 'memory', content: 'Siska remembers growing up with Satria.', aboutEntityIds: ['character:satria-dirgantara'], source: 'canon:sibling-history', confidence: 1 }); // Records a separate memory in Siska's mind.
assert(mind.query({ characterId: 'character:dhanu' }).length === 1, 'Dhanu sees only Dhanu own mind records'); // Confirms the mind query is character-scoped.
assert(mind.query({ characterId: 'character:dhanu' })[0]?.kind === 'belief', 'belief remains categorized as subjective belief'); // Confirms mental records retain their epistemic category.
assert(mind.query({ characterId: 'character:dhanu', aboutEntityId: 'character:satria-dirgantara' }).length === 1, 'mind records can be filtered by entity'); // Confirms entity-focused retrieval works.
assert(mind.renderForCharacter('character:dhanu').includes('subjective, not objective'), 'mind prompt labels thoughts as subjective'); // Confirms beliefs cannot silently become world truth in prompt context.
assert(mind.rollbackEvent('event:company-meeting') === 1, 'rewinding an event retracts its derived mental record'); // Confirms rollback revokes event-derived mental state.
assert(mind.query({ characterId: 'character:dhanu' }).length === 0, 'rewound event memory is excluded from active mind context'); // Confirms the retracted thought is no longer active.
assert(mind.query({ characterId: 'character:siska' }).length === 1, 'rewinding Dhanu event does not erase Siska unrelated memory'); // Confirms rollback does not affect unrelated character memories.
const mindCopy = CharacterMindEngine.fromJSON(mind.toJSON()); // Round-trips mind records and rewind markers through JSON.
assert(mindCopy.query({ characterId: 'character:dhanu' }).length === 0, 'mind persistence preserves event rollback'); // Confirms the revoked state remains revoked after reload.
console.log('All v3.3 character mind and social relationship tests passed.'); // Reports successful completion of this standalone test suite.
