import { LorebookSearch } from './lorebookSearch';
import { planContext } from './contextPlanner';
import { RoleplayKnowledgeGraph } from './knowledgeGraph';
import { searchCatalogBM25F, reciprocalRankFusion, searchRoleplayHybrid } from './hybridRetrieval';
import type { LorebookCatalog, CharacterRecord, AssetRecord } from './entityCatalog';
import { parseRoleplayInput } from './roleplayInput';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
}
function equal<T>(a: T, b: T, message: string): void {
  assert(a === b, `${message}; expected ${String(b)}, got ${String(a)}`);
}

const characters: CharacterRecord[] = [
  { id: 'character:nadia', name: 'Nadia Sutanto', aliases: ['Nadia'], age: '29 tahun', role: 'Chief Financial Officer', relationships: ['Istri: Dhanu Narendra.'], facts: ['Memiliki mobil pribadi Rolls-Royce Phantom VIII.'], source: 'test#1', confidence: 1 },
  { id: 'character:rania', name: 'Rania Danaswara', aliases: ['Rania'], age: '31 tahun', role: 'Head of People & HRD', relationships: [], facts: ['Memimpin fungsi People dan HRD.'], source: 'test#2', confidence: 1 },
  { id: 'character:dhanu', name: 'Dhanu Narendra', aliases: ['Dhanu'], role: 'CEO', relationships: ['Suami: Nadia Sutanto.'], facts: [], source: 'test#3', confidence: 1 },
];
const assets: AssetRecord[] = [
  { id: 'asset:phantom-nadia', name: 'Rolls-Royce Phantom VIII', normalizedName: 'rolls royce phantom viii', category: 'vehicle', ownerId: 'character:nadia', ownerName: 'Nadia Sutanto', ownerKind: 'character', scope: 'personal', operators: [], descriptors: ['personal luxury sedan'], evidence: ['Nadia owns a private Phantom VIII.'], sourceSection: 'test', confidence: 1 },
  { id: 'asset:alphard-office', name: 'Toyota Alphard Executive Lounge', normalizedName: 'toyota alphard executive lounge', category: 'vehicle', ownerId: 'organization:narendra', ownerName: 'Narendra Corporation', ownerKind: 'organization', scope: 'corporate-fleet', operators: [], descriptors: ['office operational vehicle'], evidence: ['Corporate fleet Alphard.'], sourceSection: 'test', confidence: 1 },
  { id: 'asset:alphard-ko', name: 'Toyota Alphard', normalizedName: 'toyota alphard', category: 'vehicle', ownerId: 'character:ko', ownerName: 'Ko Alvin', ownerKind: 'character', scope: 'personal', operators: [], descriptors: ['independent personal car'], evidence: ['Ko Alvin owns his Alphard.'], sourceSection: 'test', confidence: 1 },
];
const catalog: LorebookCatalog = { characters, assets, warnings: [], stats: { characters: 3, assets: 3, bytes: 1000, lines: 30 } };

// BM25F should retrieve a field match without treating a shared product model as identity.
const bm25f = searchCatalogBM25F(catalog, 'Nadia CFO', { limit: 10 });
equal(bm25f[0]?.id, 'character:nadia', 'BM25F character name + job field match');
const carHits = searchCatalogBM25F(catalog, 'Alphard', { limit: 10 }).filter(h => h.kind === 'asset');
assert(carHits.some(h => h.id === 'asset:alphard-office') && carHits.some(h => h.id === 'asset:alphard-ko'), 'BM25F can find multiple same-model identities without merging their IDs');

// Mixed roleplay input separates stage directions from spoken dialogue without
// changing the original text or assuming who spoke the quoted line.
const sampleTurn = '*aku sarapan dan minum kopi.* \"Bunda, Abang Dhanendra mau ikut bareng papi sekalian gak ke sekolahnya? Kan searah biar sekalian berangkat.\"';
const parsedTurn = parseRoleplayInput(sampleTurn);
assert(parsedTurn.original === sampleTurn, 'roleplay parser preserves the exact original message');
assert(parsedTurn.actionText === 'aku sarapan dan minum kopi.', 'asterisk stage direction is parsed as action');
assert(parsedTurn.dialogueText.includes('Abang Dhanendra') && parsedTurn.dialogueIsQuestion, 'quoted Indonesian dialogue is parsed as speech/question');
assert(parsedTurn.queryViews.some(v => v.name === 'action') && parsedTurn.queryViews.some(v => v.name === 'dialogue'), 'action and dialogue become independent retrieval views');

// RRF should reward consensus across independent ranked lists.
const fused = reciprocalRankFusion([
  { name: 'lexical', items: [{ id: 'A' }, { id: 'B' }, { id: 'C' }] },
  { name: 'field', items: [{ id: 'B' }, { id: 'A' }, { id: 'C' }] },
  { name: 'graph', items: [{ id: 'B' }, { id: 'D' }, { id: 'A' }] },
]);
equal(fused[0]?.id, 'B', 'RRF rewards cross-retriever consensus');
assert(fused[0].sources.length === 3, 'RRF preserves retrieval provenance');

const graph = new RoleplayKnowledgeGraph(catalog);
const secret = graph.registerEvent({
  id: 'secret-boardroom',
  title: 'Private boardroom conversation',
  summary: 'A private discussion about a confidential family matter.',
  participantIds: ['character:nadia', 'character:rania'],
  witnessedBy: ['character:nadia'],
  visibility: 'private',
});
assert(graph.knowsEvent('character:nadia', secret.id), 'explicit witness knows the event');
assert(!graph.knowsEvent('character:rania', secret.id), 'participant does not automatically know the conversation');

// A public event label must not turn every fact attached to that event public.
const mixedFact = {
  id: 'fact:public-event-private-detail', subjectId: 'character:nadia', predicate: 'PRIVATE_DETAIL',
  objectLabel: 'Confidential detail', text: 'A confidential detail inside an otherwise public event.',
  confidence: 1, visibility: 'private' as const,
};
const mixedVisibilityEvent = graph.registerEvent({
  id: 'event:public-with-private-fact', title: 'Public company announcement', summary: 'A public announcement with a private detail in the same scene.',
  visibility: 'public', facts: [mixedFact],
});
assert(graph.knowsEvent('character:rania', mixedVisibilityEvent.id), 'public event summary is available to everyone');
assert(!graph.canAccessChunk('character:rania', { knowledge: { eventId: mixedVisibilityEvent.id, factIds: [mixedFact.id], visibility: 'public' } }), 'factIds keep private details protected even when the parent event is public');
graph.grantFact('character:rania', mixedFact.id, 'manual', 'The private detail was separately disclosed.', mixedVisibilityEvent.id);
assert(graph.canAccessChunk('character:rania', { knowledge: { eventId: mixedVisibilityEvent.id, factIds: [mixedFact.id], visibility: 'public' } }), 'an explicit fact grant unlocks the private detail');
graph.rollbackEvent(mixedVisibilityEvent.id);
assert(!graph.knows('character:rania', mixedFact.id), 'rolling back the public scene also revokes its source-linked fact grant');

// Dynamic NPCs can be registered without broadcasting their profile to the cast.
graph.registerCharacter({ id: 'character:maya', name: 'Maya Pradipta', age: '26', role: 'Private investigator', facts: ['Works independently.'] });
assert(!graph.canKnowCharacterProfile('character:rania', 'character:maya'), 'a newly created NPC profile is private by default');
const unrecognizedVisible = planContext(new LorebookSearch(), {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'Maya Pradipta', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:rania',
  countTokens: s => Math.ceil(s.length / 4),
});
assert(!unrecognizedVisible.characters.some(c => c.id === 'character:maya'), 'seeing an unidentified person does not reveal their name or profile');
const parsedPlan = planContext(new LorebookSearch(), { maxContextTokens: 10_000, maxOutputTokens: 500, loreShare: 0.5, query: sampleTurn, messages: [], countTokens: s => Math.ceil(s.length / 4) });
assert(parsedPlan.inputAnalysis.actionText === 'aku sarapan dan minum kopi.' && parsedPlan.inputAnalysis.dialogueText.includes('Dhanendra'), 'context planner exposes roleplay-aware input analysis while retaining the original query');
const recognizedVisible = planContext(new LorebookSearch(), {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'Maya Pradipta', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:rania', recognizedCharacterIds: ['character:maya'],
  countTokens: s => Math.ceil(s.length / 4),
});
assert(recognizedVisible.characters.some(c => c.id === 'character:maya' && c.visibility === 'identity-only'), 'recognized/introduced identity can be injected without disclosing the profile');
const introductionEvent = graph.registerEvent({ id: 'event:maya-introduction', title: 'Maya introduces herself', summary: 'Maya introduced herself to Rania.' });
graph.recordIntroduction('character:rania', 'character:maya', 'Maya introduced herself to Rania.', introductionEvent.id);
assert(graph.canKnowCharacterIdentity('character:rania', 'character:maya'), 'explicit introduction grants identity');
assert(graph.rollbackEvent(introductionEvent.id), 'rewinding introduction removes its identity grant');
assert(!graph.canKnowCharacterIdentity('character:rania', 'character:maya'), 'rewinding introduction removes acquired identity knowledge');
graph.recordIntroduction('character:rania', 'character:maya', 'Maya introduced herself to Rania.');
assert(graph.canKnowCharacterIdentity('character:rania', 'character:maya'), 'explicit introduction grants identity');
assert(!graph.canKnowCharacterField('character:rania', 'character:maya', 'role'), 'introduction does not reveal a new NPC job');
const dynamicAsset = graph.registerAsset({
  id: 'asset:maya-vespa', name: 'Vespa GTS 300 Super', normalizedName: 'vespa gts 300 super',
  category: 'vehicle', ownerId: 'character:maya', ownerName: 'Maya Pradipta', ownerKind: 'character',
  scope: 'personal', operators: [], descriptors: ['personal scooter'], evidence: ['Maya owns a Vespa.'],
  sourceSection: 'runtime', confidence: 1,
});
const dynamicNpcPlan = planContext(new LorebookSearch(), {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'Maya Vespa GTS 300 Super', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:maya', countTokens: s => Math.ceil(s.length / 4),
});
assert(dynamicNpcPlan.characters.some(c => c.id === 'character:maya'), 'runtime-created NPC profile is injected without rebuilding the raw lorebook');
assert(dynamicNpcPlan.assets.some(a => a.id === dynamicAsset.id), 'runtime-registered personal inventory is searchable and owner-aware');

// One utterance grants content only to its speaker and explicitly recorded listeners.
const whisperedFact = {
  id: 'fact:whispered-budget', subjectId: 'character:nadia', predicate: 'CONFIDENTIAL_DISCLOSURE',
  objectLabel: 'Confidential budget', text: 'Nadia disclosed the confidential budget to Dhanu.',
  confidence: 1, visibility: 'private' as const,
};
const whisper = graph.recordUtterance({
  id: 'utterance:nadia-whispers-to-dhanu', speakerId: 'character:nadia',
  text: 'Nadia whispers the confidential budget to Dhanu.', heardBy: ['character:dhanu'],
  facts: [whisperedFact], factIds: [whisperedFact.id],
});
assert(graph.knowsEvent('character:dhanu', whisper.id) && graph.knows('character:dhanu', whisperedFact.id), 'explicit listener receives utterance and named fact');
assert(!graph.knowsEvent('character:rania', whisper.id) && !graph.knows('character:rania', whisperedFact.id), 'NPC outside the heardBy list receives no whisper knowledge');
assert(graph.rollbackEvent(whisper.id), 'rewind can remove an utterance event');
assert(!graph.knowsEvent('character:dhanu', whisper.id) && !graph.knows('character:dhanu', whisperedFact.id), 'rewinding an utterance revokes its event and fact grants');
assert(!graph.getEvent(whisper.id), 'rewound event is removed from the graph');

// Nonverbal observations are individual too: seeing one fact does not reveal the whole scene.
const observedFact = {
  id: 'fact:rania-sees-blue-folder', subjectId: 'character:rania', predicate: 'OBSERVED_OBJECT',
  objectLabel: 'Blue folder', text: 'Rania saw a blue folder on the desk.', confidence: 1, visibility: 'private' as const,
};
const observation = graph.recordObservation({
  id: 'observation:rania-blue-folder', observerId: 'character:rania',
  title: 'Rania notices a blue folder', summary: 'Rania directly notices the blue folder on the desk.',
  facts: [observedFact], factIds: [observedFact.id],
});
assert(graph.knowsEvent('character:rania', observation.id) && graph.knows('character:rania', observedFact.id), 'direct observer receives observed fact');
assert(!graph.knowsEvent('character:nadia', observation.id), 'other characters do not inherit an observation');

const engine = new LorebookSearch();
engine.add({
  id: 'memory:secret-boardroom',
  text: 'Private boardroom conversation about the confidential family matter and Project Nightfall.',
  knowledge: { eventId: 'secret-boardroom', visibility: 'private' },
});
engine.add({ id: 'memory:unclassified', text: 'Unclassified archive mention about Project Nightfall.' });
engine.add({ id: 'memory:public', text: 'Public press release about the new hospital opening.', knowledge: { visibility: 'public' } });

const planForRania = () => planContext(engine, {
  maxContextTokens: 20_000,
  maxOutputTokens: 1_000,
  loreShare: 0.8,
  query: 'Project Nightfall private boardroom family matter',
  messages: [],
  catalog,
  knowledgeGraph: graph,
  perspectiveCharacterId: 'character:rania',
  countTokens: s => Math.ceil(s.length / 4),
});

let raniaPlan = planForRania();
assert(!raniaPlan.memories.some(m => m.id === 'memory:secret-boardroom'), 'strict POV blocks a private event not known by Rania');
assert(!raniaPlan.memories.some(m => m.id === 'memory:unclassified'), 'strict POV blocks memories with no knowledge provenance');
const publicPlan = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'public press release hospital opening', messages: [], catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4) });
assert(publicPlan.memories.some(m => m.id === 'memory:public'), 'explicitly public relevant memories remain available');
assert(raniaPlan.characters.some(c => c.id === 'character:rania' && c.visibility === 'full'), 'POV character always receives their own full profile');
assert(!raniaPlan.characters.some(c => c.id === 'character:nadia' && c.visibility === 'full'), 'other character private profile is not exposed');
const beforeTellingShared = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'private boardroom', messages: [], catalog, knowledgeGraph: graph, speakerCharacterIds: ['character:nadia', 'character:rania'], countTokens: s => Math.ceil(s.length / 4) });
assert(!beforeTellingShared.memories.some(m => m.id === 'memory:secret-boardroom'), 'a shared multi-NPC prompt only receives memories known by every speaker');

// History is a separate leakage channel: filter whole messages and mixed-audience segments too.
const historyIsolated = planContext(engine, {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.1,
  query: 'continue the conversation', messages: [
    { id: 'history-private', role: 'assistant', text: 'Nadia whispered Project Nightfall in private.', knowledge: { eventId: 'secret-boardroom', visibility: 'private' } },
    { id: 'history-unclassified', role: 'assistant', text: 'Unclassified transcript about Project Nightfall.' },
    { id: 'history-public', role: 'assistant', text: 'The hospital opening was announced publicly.', knowledge: { visibility: 'public' } },
    { id: 'history-mixed', role: 'assistant', text: 'This raw field is replaced by visible segments only.', segments: [
      { id: 'history-mixed-public', text: 'Rania heard the public hospital announcement.', knowledge: { visibility: 'public' } },
      { id: 'history-mixed-private', text: 'Nadia whispered the secret acquisition details.', knowledge: { eventId: 'secret-boardroom', visibility: 'private' } },
    ] },
  ],
  catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania',
  countTokens: s => Math.ceil(s.length / 4),
});
const visibleHistoryText = historyIsolated.history.map(m => m.text).join('\n');
assert(!visibleHistoryText.includes('Project Nightfall'), 'strict POV removes private and unclassified transcript history');
assert(visibleHistoryText.includes('hospital opening') && visibleHistoryText.includes('public hospital announcement'), 'public full messages and public segments remain in history');
assert(!visibleHistoryText.includes('secret acquisition details') && !visibleHistoryText.includes('raw field is replaced'), 'mixed assistant response is rebuilt from allowed segments only');
assert(historyIsolated.history.every(message => message.segments === undefined && message.knowledge === undefined), 'prompt-facing history contains only sanitized text, not raw hidden segment payloads');
assert(historyIsolated.knowledge.blockedHistoryMessages === 3, 'history diagnostics count two blocked messages and one partially redacted message');

const strictWithoutPov = planContext(engine, {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'Project Nightfall', messages: [{ role: 'assistant', text: 'Public statement.', knowledge: { visibility: 'public' } }],
  catalog, knowledgeGraph: graph, knowledgeIsolation: 'strict', countTokens: s => Math.ceil(s.length / 4),
});
assert(strictWithoutPov.history.length === 0 && strictWithoutPov.memories.length === 0, 'strict mode without a POV fails closed instead of becoming global');
assert(!!strictWithoutPov.knowledge.warning, 'strict mode without a POV reports a clear integration warning');

const tinyStrictBudget = planContext(engine, {
  maxContextTokens: 512, maxOutputTokens: 480, loreShare: 0.8,
  query: 'Nadia', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4),
});
assert(tinyStrictBudget.budget.loreUsed <= tinyStrictBudget.budget.loreBudget, 'strict knowledge rule and entity context never exceed a tiny lore budget');

// Being introduced grants identity only, not the person's full profile.
graph.recordIntroduction('character:rania', 'character:nadia', 'Nadia introduced herself in the current scene.');
raniaPlan = planForRania();
const identityPlan = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'Nadia', messages: [], catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4) });
const nadiaIdentity = identityPlan.characters.find(c => c.id === 'character:nadia');
assert(nadiaIdentity?.visibility === 'identity-only', 'introduction grants identity, not age/job/private profile');
assert(!nadiaIdentity?.rendered.includes('Chief Financial Officer'), 'identity-only profile omits private job detail');
graph.grantCharacterFieldKnowledge('character:rania', 'character:nadia', 'role', 'told', 'Nadia explicitly tells Rania her job title.');
const partialProfilePlan = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'Nadia', messages: [], catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4) });
const partialNadia = partialProfilePlan.characters.find(c => c.id === 'character:nadia');
assert(partialNadia?.visibility === 'partial' && partialNadia.rendered.includes('Chief Financial Officer'), 'a character can know a specific profile field without receiving the whole profile');
assert(!partialNadia?.rendered.includes('29 tahun'), 'field-level grants do not disclose unrelated private fields');
const ageDisclosureEvent = graph.registerEvent({ id: 'event:nadia-age-disclosure', title: 'Nadia discloses her age', summary: 'Nadia tells Rania her age.' });
graph.grantCharacterFieldKnowledge('character:rania', 'character:nadia', 'age', 'told', 'Nadia stated her age.', ageDisclosureEvent.id);
assert(graph.canKnowCharacterField('character:rania', 'character:nadia', 'age'), 'field grant can be tied to a specific disclosure event');
graph.rollbackEvent(ageDisclosureEvent.id);
assert(!graph.canKnowCharacterField('character:rania', 'character:nadia', 'age'), 'rewinding a disclosure revokes only the knowledge acquired in that turn');

// Asset observation, asset details, and ownership are separate knowledge grants.
graph.grantAssetKnowledge('character:rania', 'asset:phantom-nadia', 'read', 'Rania read the vehicle model in a fleet document without owner attribution.');
const raniaKnowsModel = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'Rolls-Royce Phantom VIII', messages: [], catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4) });
const knownModel = raniaKnowsModel.assets.find(a => a.id === 'asset:phantom-nadia');
assert(!!knownModel && !knownModel.rendered.includes('Owner:'), 'knowing an asset model does not disclose its owner');
graph.grantAssetOwnershipKnowledge('character:rania', 'asset:phantom-nadia', 'told', 'Nadia explicitly told Rania she owns the Phantom.');
const raniaKnowsOwner = planContext(engine, { maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8, query: 'Rolls-Royce Phantom VIII', messages: [], catalog, knowledgeGraph: graph, perspectiveCharacterId: 'character:rania', countTokens: s => Math.ceil(s.length / 4) });
assert(raniaKnowsOwner.assets.find(a => a.id === 'asset:phantom-nadia')?.rendered.includes('Owner: Nadia Sutanto'), 'explicit ownership knowledge can be granted independently');

// A character can learn an event only after explicit telling by someone who knows it.
graph.recordTelling('character:nadia', 'character:rania', 'secret-boardroom', [], 'Nadia explicitly told Rania about the boardroom discussion.');
raniaPlan = planForRania();
assert(raniaPlan.memories.some(m => m.id === 'memory:secret-boardroom'), 'explicit telling grants event knowledge');

// An owner knows their own asset; seeing an asset does not reveal its owner.
const nadiaOwnAssetPlan = planContext(engine, {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'mobil pribadiku', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:nadia', countTokens: s => Math.ceil(s.length / 4),
});
assert(nadiaOwnAssetPlan.assets.some(a => a.id === 'asset:phantom-nadia'), 'owner can retrieve own personal inventory');
const raniaSeesCarPlan = planContext(engine, {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'Rolls-Royce Phantom VIII', messages: [], catalog, knowledgeGraph: graph,
  perspectiveCharacterId: 'character:dhanu', visibleAssetIds: ['asset:phantom-nadia'],
  countTokens: s => Math.ceil(s.length / 4),
});
const seenCar = raniaSeesCarPlan.assets.find(a => a.id === 'asset:phantom-nadia');
assert(!!seenCar, 'visible asset can be recognized');
assert(!seenCar.rendered.includes('Owner:'), 'visual observation does not reveal ownership');
assert(!seenCar.rendered.includes('Nadia Sutanto'), 'visual observation does not reveal named owner');

// Candidate filters act before PRF, preventing inaccessible documents from seeding query expansion.
const blocked = engine.search('Project Nightfall', { limit: 20, session: false, candidateFilter: c => c.id !== 'memory:secret-boardroom' });
assert(!blocked.some(h => h.id === 'memory:secret-boardroom'), 'candidateFilter blocks private retrieval candidates');

// RRF-integrated hybrid search returns ranked chunks and field/graph diagnostics.
const hybridEngine = new LorebookSearch();
hybridEngine.add({ id: 'memory:nadia-car', text: 'Nadia Sutanto received a Rolls-Royce Phantom VIII as a personal vehicle.' });
hybridEngine.add({ id: 'memory:office-car', text: 'Narendra Corporation operates a Toyota Alphard Executive Lounge as an office vehicle.' });
const hybrid = searchRoleplayHybrid(hybridEngine, catalog, 'Nadia personal Rolls-Royce Phantom', { limit: 10, pool: 20, session: false, graph, queryViews: parsedTurn.queryViews });
assert(hybrid.hits.some(h => h.id === 'memory:nadia-car'), 'hybrid retriever returns source memory');
assert(hybrid.debug.retrievalStreams.length >= 1 && hybrid.debug.fusedCandidates > 0, 'hybrid retrieval reports RRF stream diagnostics');
assert(hybrid.debug.retrievalStreams.some(s => s.name === 'roleplay-action') && hybrid.debug.retrievalStreams.some(s => s.name === 'roleplay-dialogue'), 'RRF runs separate action and dialogue retrieval streams');

// All active speakers must know the memory before it enters their shared prompt.
const multiSpeaker = planContext(engine, {
  maxContextTokens: 20_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'private boardroom', messages: [], catalog, knowledgeGraph: graph,
  speakerCharacterIds: ['character:nadia', 'character:rania'],
  countTokens: s => Math.ceil(s.length / 4),
});
assert(multiSpeaker.memories.some(m => m.id === 'memory:secret-boardroom'), 'both speakers now know the event after explicit telling');
const graphRestored = RoleplayKnowledgeGraph.fromJSON(graph.toJSON());
assert(graphRestored.knowsEvent('character:rania', 'secret-boardroom'), 'knowledge ledger survives JSON snapshot/restore');
assert(!graphRestored.knowsEvent('character:dhanu', 'secret-boardroom'), 'snapshot does not broaden event visibility');
assert(graphRestored.getCharacterProfile('character:maya')?.role === 'Private investigator', 'runtime NPC profiles survive graph save/restore');
assert(graphRestored.getAssetRecord('asset:maya-vespa')?.ownerId === 'character:maya', 'runtime inventory identities survive graph save/restore');

console.log('All roleplay knowledge + BM25F + RRF tests passed.');
