import { NarrativeContinuityEngine, analyzeTurnContinuity } from './narrativeContinuity';
import { createDhanuFamilyCanon, FamilyRelationshipGraph } from './familyRelationships';

function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(`FAIL: ${message}`); }

const sample = '*aku sarapan dan minum kopi.* "Bunda, Abang Dhanendra mau ikut bareng papi sekalian gak ke sekolahnya? Kan searah biar sekalian berangkat."';
const analysis = analyzeTurnContinuity(sample);
assert(analysis.input.actionText.includes('sarapan'), 'action is parsed as action segment');
assert(analysis.input.dialogueText.includes('Abang Dhanendra'), 'quoted dialogue remains separate');
assert(analysis.activityHints.includes('breakfast'), 'breakfast activity is detected');

const engine = new NarrativeContinuityEngine({ id: 'scene:penthouse-breakfast', timeLabel: 'morning', locationId: 'location:penthouse', locationLabel: 'Penthouse' });
engine.setActivity({ id: 'event:breakfast', actorIds: ['character:dhanu'], activity: 'breakfast', description: 'Dhanu is having breakfast.' });
engine.addIntention({ id: 'event:school-plan', actorIds: ['character:dhanu', 'character:dhanendra'], targetLocationId: 'location:school', description: 'Possible shared trip to school.' });
assert(engine.getState().locationId === 'location:penthouse', 'intention does not change current location');
assert(engine.getState().characterStates['character:dhanu'].present, 'intention does not make character disappear');
assert(engine.getEvent('event:school-plan')?.status === 'pending', 'planned trip remains pending');
engine.depart({ id: 'event:depart', actorIds: ['character:dhanu', 'character:dhanendra'], targetLocationId: 'location:school', description: 'They leave the penthouse.' });
assert(engine.getState().characterStates['character:dhanu'].present === false, 'departure marks travellers absent from current scene');
assert(engine.getState().locationId === 'location:penthouse', 'departure alone does not claim arrival');
engine.arrive({ id: 'event:arrival', actorIds: ['character:dhanu', 'character:dhanendra'], locationId: 'location:school', locationLabel: 'School', description: 'They arrive at school.' });
assert(engine.getState().locationId === 'location:school', 'explicit arrival changes current location');
assert(engine.getState().characterStates['character:dhanu'].present, 'arriving characters become present');
assert(engine.rollbackEvent('event:arrival'), 'arrival can be rewound');
assert(engine.getState().locationId === 'location:penthouse', 'rewind restores pre-arrival location');
const savedAfterArrival = NarrativeContinuityEngine.fromJSON((() => { const live = new NarrativeContinuityEngine({ id: 'scene:save-test', locationId: 'location:penthouse' }); live.arrive({ id: 'event:save-arrival', actorIds: ['character:dhanu'], locationId: 'location:school', description: 'arrived' }); return live.toJSON(); })());
assert(savedAfterArrival.getState().locationId === 'location:school', 'current scene persists through JSON');
assert(savedAfterArrival.rollbackEvent('event:save-arrival') && savedAfterArrival.getState().locationId === 'location:penthouse', 'saved baseline allows correct rollback after restore');
const restored = NarrativeContinuityEngine.fromJSON(engine.toJSON());
assert(restored.getState().locationId === 'location:penthouse', 'scene state persists through JSON');

const family = createDhanuFamilyCanon();
assert(family.addressRole('character:dhanu-father', 'character:dhanu') === 'parent', 'Bapak is Dhanu real parent');
assert(family.addressRole('character:dhanu', 'character:dhanu-father') === 'child', 'Dhanu is Bapak real child, not son-in-law');
assert(family.addressRole('character:hermawan', 'character:dhanu') === 'parent-in-law', 'Hermawan is Dhanu father-in-law');
assert(family.addressRole('character:citra', 'character:dhanu') === 'parent-in-law', 'Citra is Dhanu mother-in-law');
assert(family.addressRole('character:dhanu', 'character:hermawan') === 'child-in-law', 'Dhanu is Hermawan son-in-law');
assert(!family.has('character:dhanu-father', 'PARENT_IN_LAW_OF', 'character:dhanu'), 'biological parent relation is never relabelled as in-law');
const familyPrompt = family.renderForCharacter('character:dhanu');
assert(familyPrompt.includes('Bapak is the BIOLOGICAL PARENT') && familyPrompt.includes('Ibu is the BIOLOGICAL PARENT'), 'prompt context explicitly identifies Bapak and Ibu as real parents');
assert(familyPrompt.includes('Hermawan is the PARENT-IN-LAW') && familyPrompt.includes('Citra is the PARENT-IN-LAW'), 'prompt context explicitly identifies Hermawan and Citra as in-laws');
const familyRestored = FamilyRelationshipGraph.fromJSON(family.toJSON());
assert(familyRestored.addressRole('character:dhanu', 'character:citra') === 'child-in-law', 'family relations persist');
console.log('All v3.1 narrative continuity + family relationship tests passed.');
