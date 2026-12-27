/**
 * Read-only integration test against the user's original lorebook.
 *
 * Usage after compiling the package:
 *   node dist/roleplaySearch.realCorpus.test.js /path/to/Lorebook_nadia_2.txt
 *
 * This test never rewrites, normalizes, or exports the lorebook. It reads the
 * exact source text and exercises only the module's parser/retrieval/planner.
 */

declare const require: (id: string) => any;
declare const process: { argv: string[] };

import { LorebookSearch } from './lorebookSearch';
import { splitLorebook } from './scene';
import { planContext } from './contextPlanner';
import { buildLorebookCatalog } from './entityCatalog';
import { RoleplayKnowledgeGraph } from './knowledgeGraph';
import { searchCatalogBM25F } from './hybridRetrieval';

const fs = require('node:fs');
const crypto = require('node:crypto');

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(`FAIL: ${message}`);
}
function hash(s: string): string {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

const corpusPath = process.argv[2] ?? 'Lorebook_nadia_2.txt';
const bytesBefore = fs.readFileSync(corpusPath);
const sourceHashBefore = hash(bytesBefore.toString('utf8'));
const source = bytesBefore.toString('utf8');
const catalog = buildLorebookCatalog(source);

assert(catalog.characters.length >= 50, `expected at least 50 canonical character profiles, got ${catalog.characters.length}`);
assert(catalog.assets.length >= 90, `expected at least 90 scoped assets, got ${catalog.assets.length}`);
assert(!catalog.characters.some(c => /dinamika hubungan|instagram profil|rechecked npc source/i.test(c.name)), 'section labels must not become character profiles');

const nadia = catalog.characters.find(c => c.id === 'character:nadia-sutanto');
assert(nadia, 'Nadia profile exists');
assert(nadia.role?.includes('Chief Financial Officer'), 'Nadia CFO role is extracted');
assert(nadia.relationships.some(x => /Istri: dr\. Dhanu Narendra/i.test(x)), 'Nadia-Dhanu marriage relationship is extracted');
assert(nadia.age === undefined, 'missing age remains unknown instead of being invented');
const rania = catalog.characters.find(c => c.id === 'character:rania-danaswara-m-psi-psikolog');
assert(rania, 'Rania profile exists for NPC knowledge-isolation tests');
assert(catalog.characters.some(c => c.name === 'Bapak') && catalog.characters.some(c => c.name === 'Ibu'), 'parents are separate character records');
assert(catalog.characters.some(c => c.name === 'Hermawan Sutanto') && catalog.characters.some(c => c.name === 'Mami Citra'), 'Hermawan and Mami Citra are separate records');
assert(catalog.characters.find(c => c.name === 'Siti')?.role === 'housekeeper di Master Penthouse PIK 2', 'inline NPC job extraction excludes unrelated outfit description');
assert(catalog.characters.find(c => c.name === 'Suster Rini')?.role === 'perawat di RS Pondok Indah', 'NPC role extraction strips trailing punctuation');

const phantomNadia = catalog.assets.find(a => /phantom/i.test(a.name) && a.ownerId === 'character:nadia-sutanto');
const phantomJetQuay = catalog.assets.find(a => /phantom/i.test(a.name) && a.ownerId === 'organization:jetquay-changi');
assert(phantomNadia && phantomJetQuay && phantomNadia.id !== phantomJetQuay.id, 'Nadia and JetQuay Phantom vehicles remain distinct');

const alphards = catalog.assets.filter(a => /alphard/i.test(a.name));
const alphardOwners = new Set(alphards.map(a => a.ownerId ?? `unknown:${a.id}`));
assert(alphards.length >= 5 && alphardOwners.size >= 5, 'independent Alphard identities are not collapsed by model name');
assert(alphards.some(a => a.ownerId === 'organization:narendra-hermawan' && a.scope === 'corporate-fleet'), 'corporate operational Alphard is represented');
assert(alphards.some(a => a.ownerId === 'organization:kasultanan-ngayogyakarta' && a.scope === 'institutional-fleet'), 'Keraton Alphard is represented independently');
assert(alphards.some(a => a.ownerId === 'character:ko-alvin' && a.scope === 'personal'), 'Ko Alvin personal Alphard is represented independently');

// Field retrieval keeps exact owner/job fields distinct from same-model names.
const bm25fNadia = searchCatalogBM25F(catalog, 'Nadia CFO', { limit: 10 });
assert(bm25fNadia[0]?.id === 'character:nadia-sutanto', 'BM25F prioritizes Nadia name and CFO role fields');
const knowledgeGraph = new RoleplayKnowledgeGraph(catalog);
assert(phantomNadia && knowledgeGraph.canKnowAsset('character:nadia-sutanto', phantomNadia), 'asset owner inherently knows their own asset');
assert(phantomNadia && !knowledgeGraph.canKnowAsset('character:rania-danaswara-m-psi-psikolog', phantomNadia), 'other NPC does not automatically know private asset details');
const colossalBeds = catalog.assets.filter(a => /colossal square emperor|colossal imperial floral sanctuary/i.test(a.name));
assert(colossalBeds.length === 1 && colossalBeds[0].locationName?.includes('Casa de Luna'), 'repeated catalogue and invoice mentions of the same commissioned bed resolve to one room-assigned asset');
const roomBeds = catalog.assets.filter(a => a.category === 'bedding' && /Casa de Luna/i.test(a.locationName ?? '') && /bed/i.test(a.name));
assert(new Set(roomBeds.map(a => a.locationId)).size >= 3, 'different room beds inside the same house retain separate room identities');

const chunks = splitLorebook(source, { targetTokens: 220, maxTokens: 320, idPrefix: 'real-lore' });
const engine = new LorebookSearch();
engine.addMany(chunks);
engine.compact();

const makePlan = (query: string, messages: { role: string; text: string; id?: string }[] = []) => planContext(engine, {
  maxContextTokens: 30_000,
  maxOutputTokens: 2_000,
  fixedTokens: 1_000,
  loreShare: 0.4,
  query,
  messages,
  catalog,
  lang: 'id',
});

const nadiaCar = makePlan('Nadia punya Rolls-Royce Phantom VIII');
assert(nadiaCar.characters.some(c => c.id === 'character:nadia-sutanto'), 'active Nadia profile is inserted');
assert(nadiaCar.assets.length === 1 && nadiaCar.assets[0].ownerId === 'character:nadia-sutanto' && /Phantom/i.test(nadiaCar.assets[0].name), 'Nadia car query returns only Nadia personal Phantom');
assert(nadiaCar.loreText.indexOf('[Character profile: Nadia Sutanto]') < nadiaCar.loreText.indexOf('[Asset:'), 'character canon appears before asset/event memory');

const pronounCar = makePlan('What car does she own?', [
  { role: 'assistant', text: 'Nadia Sutanto sedang menyiapkan perjalanan dan mengecek mobil pribadinya.' },
]);
assert(pronounCar.assets.length === 1 && pronounCar.assets[0].ownerId === 'character:nadia-sutanto', 'single active character resolves pronoun inventory query');

const officeAlphard = makePlan('mobil operasional kantor Alphard');
assert(officeAlphard.assets.length === 1 && officeAlphard.assets[0].ownerId === 'organization:narendra-hermawan', 'office query returns corporate Alphard only');
const keratonAlphard = makePlan('mobil Alphard Keraton');
assert(keratonAlphard.assets.length === 1 && keratonAlphard.assets[0].ownerId === 'organization:kasultanan-ngayogyakarta', 'Keraton query does not include unrelated institutional fleets');
const koAlvinAlphard = makePlan('Alphard milik Ko Alvin');
assert(koAlvinAlphard.assets.length === 1 && koAlvinAlphard.assets[0].ownerId === 'character:ko-alvin', 'Ko Alvin query returns his independent Alphard only');

const pillows = makePlan('Nadia bantal nanofiber di Casa de Luna');
assert(pillows.assets.length === 1 && /pillow/i.test(pillows.assets[0].name), 'pillow query returns the small pillow inventory record, not other bedding');
const duvet = makePlan('jenis duvet di master suite Casa de Luna');
assert(duvet.assets.length === 1 && /duvet/i.test(duvet.assets[0].name) && /Casa de Luna/i.test(duvet.assets[0].rendered), 'duvet query resolves the correct small item and its house/room location');
const guestBed = makePlan('kasur kamar tamu VVIP Casa de Luna');
assert(guestBed.assets.length === 1 && /VVIP Guest Room/i.test(guestBed.assets[0].rendered), 'room-specific bed query does not return other beds from the same house');
const phone = makePlan('ponsel milik Nadia');
assert(phone.assets.length === 1 && /Pixel/i.test(phone.assets[0].name) && phone.assets[0].ownerId === 'character:nadia-sutanto', 'phone query returns Nadia phone only');

// Strict character knowledge: presence/participation does not imply hearing a private event.
const privateEvent = knowledgeGraph.registerEvent({
  id: 'real-corpus-private-test-event',
  title: 'Private VVIP conversation',
  summary: 'A private discussion that only Nadia directly witnessed.',
  participantIds: ['character:nadia-sutanto', 'character:rania-danaswara-m-psi-psikolog'],
  witnessedBy: ['character:nadia-sutanto'],
  visibility: 'private',
});
const knowledgeEngine = new LorebookSearch();
knowledgeEngine.add({ id: 'private-event-memory', text: 'Private VVIP conversation about confidential family plans.', knowledge: { eventId: privateEvent.id, visibility: 'private' } });
knowledgeEngine.add({ id: 'unclassified-memory', text: 'Unclassified confidential archive memory about family plans.' });
const strictRaniaPlan = () => planContext(knowledgeEngine, {
  maxContextTokens: 12_000, maxOutputTokens: 1_000, loreShare: 0.8,
  query: 'confidential family plans private VVIP conversation', messages: [], catalog,
  knowledgeGraph, perspectiveCharacterId: 'character:rania-danaswara-m-psi-psikolog',
  countTokens: text => Math.ceil(text.length / 4),
});
let raniaKnowledgePlan = strictRaniaPlan();
assert(!raniaKnowledgePlan.memories.some(m => m.id === 'private-event-memory'), 'strict Rania POV excludes private event she did not witness');
assert(!raniaKnowledgePlan.memories.some(m => m.id === 'unclassified-memory'), 'strict Rania POV excludes unclassified memory provenance');
assert(raniaKnowledgePlan.characters.some(c => c.id === 'character:rania-danaswara-m-psi-psikolog'), 'strict POV includes Rania own canonical profile');
knowledgeGraph.recordTelling('character:nadia-sutanto', 'character:rania-danaswara-m-psi-psikolog', privateEvent.id, [], 'Nadia explicitly tells Rania about the event.');
raniaKnowledgePlan = strictRaniaPlan();
assert(raniaKnowledgePlan.memories.some(m => m.id === 'private-event-memory'), 'explicit telling adds the event to Rania knowledge');

assert(nadiaCar.budget.loreUsed + nadiaCar.budget.historyUsed <= nadiaCar.budget.usable, 'assembled context remains within the usable budget');
const bytesAfter = fs.readFileSync(corpusPath);
assert(hash(bytesAfter.toString('utf8')) === sourceHashBefore, 'original lorebook bytes remain unchanged');

console.log('Read-only real-corpus integration passed.');
console.log(JSON.stringify({
  bytes: catalog.stats.bytes,
  lines: catalog.stats.lines,
  characters: catalog.stats.characters,
  assets: catalog.stats.assets,
  chunks: chunks.length,
  distinctAlphardOwners: alphardOwners.size,
  knowledgeIsolationChecks: 5,
  bm25fChecks: 1,
  NadiaAge: nadia.age ?? null,
  NadiaRole: nadia.role,
  sourceSHA256: sourceHashBefore,
}, null, 2));
