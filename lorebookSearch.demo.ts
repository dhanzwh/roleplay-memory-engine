/**
 * Demo + self-test. Run with:  npx tsx lorebookSearch.demo.ts
 * (add --expose-gc for accurate memory numbers: node --expose-gc --import tsx lorebookSearch.demo.ts)
 */
import { LorebookSearch, Chunk, SearchInfo } from './lorebookSearch';
import { parseStamps, parseTimeRefs, splitLorebook, dayNum, estimateTokens } from './scene';
import { planContext, ChatMessage } from './contextPlanner';
import { RoleplayMemoryEngine } from './roleplayMemoryEngine';

let fails = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};
const G = globalThis as any;

// ---------------------------------------------------------------------------
console.log('\n=== 1. Header parsing ===');
const h1 = parseStamps('Minggu, 26 Desember 2024 | JW Marriott Medan, Grand Hall\nIsi cerita.')[0];
check('date', h1 && h1.t === dayNum(2024, 12, 26), String(h1?.t));
check('venue / sub', h1?.venue === 'jw marriott medan' && h1?.sub === 'grand hall', `${h1?.venue} / ${h1?.sub}`);
const h2 = parseStamps('[Thursday, December 26, 2024 19:30 WIB | Grand Hall, JW Marriott Medan]')[0];
check('english + time', h2 && Math.abs((h2.t as number) - (dayNum(2024, 12, 26) as number) - (19 * 60 + 30) / 1440) < 1e-9 && h2.hasTime);
const h3 = parseStamps('26/12/2024 • Warung Kopi Tuku')[0];
check('numeric date + bullet', h3 && h3.t === dayNum(2024, 12, 26) && h3.venue === 'warung kopi tuku');
check('mid-sentence date is NOT a header', parseStamps('Pada 26 Desember 2024 mereka pergi ke pasar.').length === 0);
const now = dayNum(2024, 12, 27) as number;
const refs = parseTimeRefs('kemarin kita ngapain? dan 3 hari lalu? terus tanggal 20 Desember', now);
check('relative + explicit time refs', refs.length === 3 && refs.some((r) => Math.abs(r.t - (now - 1)) < 1e-9) && refs.some((r) => Math.abs(r.t - (now - 3)) < 1e-9) && refs.some((r) => r.t === dayNum(2024, 12, 20)));
check('english relative', parseTimeRefs('what happened two weeks ago, and yesterday?', now).length === 2);

// ---------------------------------------------------------------------------
console.log('\n=== 2. Time + place aware ranking ===');
const lore: Chunk[] = [
  { id: 'c1', text: 'Kamis, 19 Desember 2024 | JW Marriott Medan, Grand Hall\nLyra dan Kael menghadiri gala amal. Marta berpidato soal dana yayasan.' },
  { id: 'c2', text: 'Rabu, 25 Desember 2024 | Warung Kopi Tuku, Medan\nKael dan Mira membahas rencana perjalanan sambil minum kopi. Mira bilang dia takut.' },
  { id: 'c3', text: 'Kamis, 26 Desember 2024 | JW Marriott Medan, Grand Hall\nPesta ulang tahun Marta. Lyra bertengkar dengan Kael soal utang lama.' },
  { id: 'c4', text: 'Kamis, 26 Desember 2024 | Bandara Kualanamu\nMira berangkat ke Jakarta; Kael mengantar sampai gerbang keberangkatan.' },
  { id: 'c5', text: 'Selasa, 31 Desember 2024 | JW Marriott Medan, Grand Hall\nPesta tahun baru: Lyra mengkhianati Kael dan membocorkan lokasi kemah.' },
  { id: 'c6', text: 'Senin, 2 Desember 2024 | Hotel Santika Medan, Ballroom\nPesta ulang tahun Marta. Lyra bertengkar dengan Kael soal utang lama.' },
  { id: 'c7', text: 'Friday, December 20, 2024 | JW Marriott Medan, Lobby\nKael met the lawyer in the lobby to discuss the foundation debt.' },
];
const venues = ['Pasar Petisah', 'Taman Ahmad Yani', 'Stasiun Medan', 'Rumah Sakit Columbia', 'Kampus USU', 'Pelabuhan Belawan', 'Mal Centre Point', 'Masjid Raya'];
for (let i = 0; i < 70; i++) {
  lore.push({ id: `f${i}`, text: `Senin, ${1 + (i % 28)} Desember 2024 | ${venues[i % venues.length]}\nHari berjalan tenang. Warga sibuk dengan urusan masing-masing dan cuaca cerah sepanjang hari nomor ${i}.` });
}
const eng = new LorebookSearch();
eng.addMany(lore);
const msgsMarriott: ChatMessage[] = [
  { role: 'assistant', text: 'Jumat, 27 Desember 2024 | JW Marriott Medan, Grand Hall\nKael berdiri di dekat panggung sambil memandangi tamu yang datang.' },
];
const rank = (q: string, ctx: ChatMessage[], id: string, o: any = {}) => {
  const ids = eng.search(q, { context: ctx, limit: 20, session: false, ...o }).map((h) => h.id);
  return ids.indexOf(id) + 1 || 99;
};
const off = { weights: { place: 0, tprox: 0, age: 0, future: 0 } };

const msgsSantika: ChatMessage[] = [
  { role: 'assistant', text: 'Jumat, 27 Desember 2024 | Hotel Santika Medan, Ballroom\nKael berdiri di dekat panggung sambil memandangi tamu yang datang.' },
];
const QP = 'Marta marah soal utang lama lagi';
let a = rank(QP, msgsMarriott, 'c3');
let b = rank(QP, msgsMarriott, 'c6');
check('scene at Marriott: the Marriott look-alike (c3) wins', a < b, `c3 rank ${a} vs c6 rank ${b}`);
a = rank(QP, msgsSantika, 'c3');
b = rank(QP, msgsSantika, 'c6');
check('scene at Santika: the SAME query now prefers the Santika look-alike (c6)', b < a, `c3 rank ${a} vs c6 rank ${b}`);

a = rank('kemarin kita ngapain di bandara?', msgsMarriott, 'c4');
check('"kemarin" finds the 26 Dec scene', a === 1, `rank ${a}`);
a = rank('dua hari lalu kami ngapain aja ya', msgsMarriott, 'c2');
check('"dua hari lalu" finds the 25 Dec scene with ZERO shared words', a === 1, `rank ${a} (without time features: ${rank('dua hari lalu kami ngapain aja ya', msgsMarriott, 'c2', off)})`);
a = rank('apa yang terjadi tanggal 19 Desember?', msgsMarriott, 'c1');
check('explicit date finds its scene', a === 1, `rank ${a}`);
a = rank('waktu di warung kopi itu Mira bilang apa', msgsMarriott, 'c2');
check('place mentioned by nickname ("warung kopi")', a === 1, `rank ${a}`);
const fut = eng.search('Lyra mengkhianati Kael', { context: msgsMarriott, limit: 10, session: false });
const futNo = eng.search('Lyra mengkhianati Kael', { context: msgsMarriott, limit: 10, session: false, weights: { future: 0 } });
const c5 = fut.find((h) => h.id === 'c5');
const c5No = futNo.find((h) => h.id === 'c5');
check('event dated AFTER the current scene is penalised', !!c5 && !!c5No && c5.features.future === 1 && c5.score < c5No.score - 0.7, `score ${c5?.score.toFixed(2)} vs ${c5No?.score.toFixed(2)} without the penalty`);
const noScene = eng.search('Lyra mengkhianati Kael', { limit: 5, session: false, scene: null }).find((h) => h.id === 'c5');
check('no scene known -> no time penalty', !!noScene && noScene.features.future === 0);

const msgsMoved: ChatMessage[] = [
  { role: 'assistant', text: 'Kamis, 26 Desember 2024 | JW Marriott Medan, Grand Hall\nLyra bertengkar dengan Kael di tengah pesta, gelas pecah di lantai.' },
  { role: 'user', text: 'Aku pergi.' },
  { role: 'assistant', text: 'Jumat, 27 Desember 2024 | Bandara Kualanamu\nKael menunggu di dekat gerbang keberangkatan, jam tangannya berdetak.' },
];
let info: SearchInfo | null = null;
const top = eng.search('kita ngapain sekarang?', { context: msgsMoved, limit: 3, session: false, debug: (i) => (info = i) }).map((h) => h.id);
const inf = info as SearchInfo | null;
check('scene change detected, new scene wins', !!inf && inf.sceneBoundary === 1 && top[0] === 'c4', `boundary=${inf?.sceneBoundary} top=${top.join(',')} scene=${inf?.scene?.venue}`);

// ---------------------------------------------------------------------------
console.log('\n=== 3. Big lorebook (>= 5 MB plain text) ===');
let seed = 12345;
const rnd = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const syl = ['ka', 'ri', 'lo', 'mu', 'ta', 'ne', 'shi', 'ra', 'do', 'vel', 'an', 'is', 'or', 'ul', 'be'];
const nm = () => { let s = ''; const n = 2 + Math.floor(rnd() * 2); for (let i = 0; i < n; i++) s += pick(syl); return s[0].toUpperCase() + s.slice(1); };
const names = Array.from({ length: 400 }, nm).concat(['Lyra', 'Kael', 'Mira', 'Marta']);
const places = Array.from({ length: 150 }, () => `${pick(['Hotel', 'Kafe', 'Taman', 'Rumah', 'Pasar', 'Kuil', 'Benteng', 'Kampus'])} ${nm()}${rnd() < 0.5 ? ' Medan' : ''}, ${pick(['Lobi', 'Ruang Utama', 'Teras', 'Aula', 'Dapur', 'Gerbang', 'Lantai 2'])}`);
const verbsId = ['menyerang', 'menagih utang kepada', 'berbicara dengan', 'mengkhianati', 'menolong', 'menyembunyikan rahasia dari', 'berdebat dengan', 'mengantar', 'mencari', 'memeluk', 'menuduh', 'melindungi'];
const verbsEn = ['argued with', 'rescued', 'betrayed', 'followed', 'warned', 'thanked', 'searched for'];
const objs = ['pedang tua', 'surat rahasia', 'peta kuno', 'kotak emas', 'kunci perak', 'cincin keluarga', 'the old ledger', 'a silver key', 'the hidden map'];
const wd = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const mo = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const base = dayNum(2023, 1, 1) as number;
const tG0 = Date.now();
const parts: string[] = [];
let totalLen = 0;
let scenes = 0;
let day = 0;
const needleAt = new Set([2100, 5400, 8800]);
while (totalLen < 5.3e6 || scenes < 9000) {
  day += rnd() * 0.12;
  const d = new Date((base + Math.floor(day)) * 86400000);
  let header = `${wd[d.getUTCDay()]}, ${d.getUTCDate()} ${mo[d.getUTCMonth()]} ${d.getUTCFullYear()} | ${pick(places)}`;
  let body = '';
  const n = 3 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const en = rnd() < 0.3;
    body += en
      ? `${pick(names)} ${pick(verbsEn)} ${pick(names)} about ${pick(objs)}. `
      : `${pick(names)} ${pick(verbsId)} ${pick(names)} soal ${pick(objs)}, lalu ${pick(['pergi ke', 'kembali dari', 'menunggu di'])} ${pick(['pasar', 'rumah', 'jembatan', 'hutan', 'gerbang', 'dapur'])} ${rnd() < 0.15 ? 'gue nggak mau ' + pick(['balik', 'bayar', 'ikut']) : ''}. `;
  }
  if (needleAt.has(scenes)) {
    header = `Kamis, 14 Maret 2024 | Kuil Naga Merah, Pegunungan Karo`;
    body = 'Kael menemukan pedang Dawnbreaker di dasar sungai dekat kuil. Mira bersumpah tidak akan memberi tahu siapa pun soal lokasinya. ';
  }
  const piece = `${header}\n${body.trim()}\n\n`;
  parts.push(piece);
  totalLen += piece.length;
  scenes++;
}
const raw = parts.join('');
console.log(`generated ${scenes} scenes, ${(raw.length / 1e6).toFixed(2)} MB in ${Date.now() - tG0} ms`);

const t1 = Date.now();
const raws = splitLorebook(raw, { targetTokens: 220, maxTokens: 320, idPrefix: 'lb' });
console.log(`splitLorebook: ${raws.length} chunks in ${Date.now() - t1} ms (avg ${Math.round(raws.reduce((s, c) => s + estimateTokens(c.text), 0) / raws.length)} tokens/chunk)`);
const allHaveHeader = raws.slice(0, 2000).every((c) => parseStamps(c.text, { max: 1 }).length === 1);
check('every chunk carries its own date + place', allHaveHeader);

// Chunks for the last 40 scenes remember which chat message they summarise.
const chunks: Chunk[] = raws.map((c, i) => ({ ...c, source: i >= raws.length - 40 ? `m${i - (raws.length - 40)}` : undefined }));
const t2 = Date.now();
const big = new LorebookSearch();
big.addMany(chunks);
const tIndex = Date.now() - t2;
big.compact();
if (G.gc) G.gc();
const heap1 = G.process.memoryUsage().heapUsed / 1048576;
console.log(`index: ${tIndex} ms for ${big.size} chunks; heap after compact ~${heap1.toFixed(0)} MB${G.gc ? '' : ' (not gc-measured)'}`);

const t3 = Date.now();
const snap = big.snapshot();
const tSnap = Date.now() - t3;
const t4 = Date.now();
const big2 = LorebookSearch.fromSnapshot(snap);
const tLoad = Date.now() - t4;
console.log(`snapshot: ${(snap.bin.byteLength / 1e6).toFixed(1)} MB binary + ${(snap.meta.length / 1e6).toFixed(1)} MB meta, create ${tSnap} ms, LOAD ${tLoad} ms (vs ${tIndex} ms rebuild)`);
const qs = ['Kael menemukan pedang Dawnbreaker', 'siapa yang mengkhianati Lyra', 'gue nggak mau bayar utang', 'kemarin Mira ngapain', 'Marta menagih utang'];
let same = true;
for (const q of qs) {
  const x = big.search(q, { limit: 30, session: false }).map((h) => h.id).join();
  const y = big2.search(q, { limit: 30, session: false }).map((h) => h.id).join();
  if (x !== y) same = false;
}
check('restored snapshot gives identical results', same);

const needleIds = raws.filter((c) => c.text.includes('Dawnbreaker')).map((c) => c.id);
const nh = big2.search('di mana Kael menemukan pedang Dawnbreaker?', { limit: 10, session: false }).map((h) => h.id);
check('needle in the 5 MB haystack found (top 3)', nh.slice(0, 3).some((id) => needleIds.includes(id)), `rank ${nh.findIndex((id) => needleIds.includes(id)) + 1} of ${needleIds.length} needles`);
const nh2 = big2.search('waktu di kuil naga merah itu Mira bilang apa', { limit: 10, session: false }).map((h) => h.id);
check('place nickname ("kuil naga merah") finds that venue', nh2.slice(0, 3).some((id) => needleIds.includes(id)), `rank ${nh2.findIndex((id) => needleIds.includes(id)) + 1}`);

const lat: number[] = [];
const ctxBig: ChatMessage[] = [{ role: 'assistant', text: 'Rabu, 10 Juli 2024 | Taman Kari, Teras\nKael menatap Lyra yang menunggu di dekat gerbang.' }];
for (let i = 0; i < 30; i++) {
  const s = Date.now();
  big2.search(pick(qs) + ' ' + pick(names), { context: ctxBig, limit: 120, pool: 400, session: false });
  lat.push(Date.now() - s);
}
lat.sort((x, y) => x - y);
console.log(`search latency (limit 120, pool 400): median ${lat[15]} ms, p90 ${lat[27]} ms`);

// ---------------------------------------------------------------------------
console.log('\n=== 4. Context planner: 250k window, 40% lorebook / 60% recent messages ===');
const history: ChatMessage[] = [];
for (let i = 0; i < 420; i++) {
  const d = new Date(((dayNum(2024, 6, 1) as number) + i * 0.4) * 86400000);
  const hdr = `${wd[d.getUTCDay()]}, ${d.getUTCDate()} ${mo[d.getUTCMonth()]} ${d.getUTCFullYear()} | Taman Kari, Teras`;
  let body = '';
  for (let k = 0; k < 24; k++) body += `${pick(names)} ${pick(verbsId)} ${pick(names)} soal ${pick(objs)}, sementara angin malam berhembus pelan di antara pepohonan. `;
  history.push({ id: `m${i}`, role: i % 2 ? 'user' : 'assistant', text: `${hdr}\n${body}` });
}
big2.resetSession();
const T = Date.now();
const plan = planContext(big2, {
  maxContextTokens: 250_000,
  maxOutputTokens: 8_000,
  loreShare: 0.4,
  fixedTokens: 3_000,
  query: 'kemarin Kael dan Lyra ngobrolin apa soal pedang tua?',
  messages: history,
});
const tPlan = Date.now() - T;
const B = plan.budget;
console.log(JSON.stringify(B).replace(/,"/g, ', "'));
console.log(`plan time ${tPlan} ms; scene: ${plan.scene?.raw}`);
check('lore tokens within its budget (+spill)', B.loreUsed <= B.loreBudget + B.spilledToLore);
check('history tokens within its budget (+spill)', B.historyUsed <= B.historyBudget + B.spilledToHistory);
check('total never exceeds usable window', B.loreUsed + B.historyUsed <= B.usable, `${B.loreUsed + B.historyUsed} / ${B.usable}`);
check('window is filled (>= 98%)', (B.loreUsed + B.historyUsed) / B.usable >= 0.98, `${(((B.loreUsed + B.historyUsed) / B.usable) * 100).toFixed(1)}%`);
check('history is a contiguous newest-first window', plan.history.length > 0 && plan.history[plan.history.length - 1].id === history[history.length - 1].id);
const inHist = new Set(plan.history.map((m) => m.id));
const dup = plan.memories.filter((m) => { const c = big2.getChunk(m.id); return c?.source && inHist.has(c.source); });
check('memories already covered by included messages are skipped', dup.length === 0);
const ts = plan.memories.map((m) => m.stamp?.t ?? -1);
check('memories are in story order', ts.every((v, i) => i === 0 || v >= ts[i - 1]));
console.log('first memory block lines:\n' + plan.loreText.split('\n').slice(0, 5).join('\n'));

for (const share of [0.1, 0.4, 0.8]) {
  const p = planContext(big2, { maxContextTokens: 250_000, maxOutputTokens: 8_000, loreShare: share, fixedTokens: 3_000, query: 'Kael pedang Dawnbreaker', messages: history });
  console.log(`slider ${Math.round(share * 100)}% lore -> memories ${p.budget.memoriesIncluded}, lore ${p.budget.loreUsed} tok, history ${p.budget.historyUsed} tok (${p.budget.messagesIncluded}/${p.budget.messagesTotal} msgs)`);
}
const p2 = planContext(big2, { maxContextTokens: 250_000, maxOutputTokens: 8_000, loreShare: 0.4, query: 'Kael pedang Dawnbreaker', messages: history.slice(-6) });
check('short chat: unused history budget flows to lorebook', p2.budget.spilledToLore > 0 && p2.budget.loreUsed > p2.budget.loreBudget, `lore ${p2.budget.loreUsed} > own share ${p2.budget.loreBudget}`);
const p3 = planContext(big2, { maxContextTokens: 250_000, maxOutputTokens: 8_000, loreShare: 0.4, query: 'Kael pedang Dawnbreaker', messages: history, spillover: false });
check('spillover can be turned off', p3.budget.spilledToLore === 0 && p3.budget.spilledToHistory === 0);


 // ---------------------------------------------------------------------------
console.log('\n=== 5. Roleplay memory context assembly at campaign scale ===');
console.log(`runtime Node ${G.process?.versions?.node ?? 'unknown'}; warm-up 2; measured iterations 9; latency summary median/p90`);
const percentile = (values: number[], p: number) => values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
const benchmarkNow = () => typeof G.performance?.now === 'function' ? G.performance.now() : Date.now();
for (const memoryCount of [250, 1000, 2500]) {
  const engine = new RoleplayMemoryEngine();
  const createdAt = Date.UTC(2024, 0, 1);
  for (let i = 0; i < memoryCount; i++) {
    engine.ingest({
      id: `context-bench-source-${i}`,
      sourceType: 'immutable-lorebook',
      kind: 'canon',
      reviewStatus: 'accepted',
      createdAt: createdAt + i,
      storyTime: createdAt + i,
      segmentRecords: false,
      text: `Campaign record ${i}: Kael documented ledger entry ${i}, including the archive witness and the expedition's verified supply inventory. ${i % 25 === 0 ? 'The Dawnbreaker expedition was confirmed in this source.' : 'Routine expedition records were confirmed in this source.'} The record remains part of the campaign's source-backed history.`,
    });
  }
  for (let entityIndex = 0; entityIndex < 32; entityIndex++) {
    const entityId = `project:context-bench-${entityIndex}`;
    engine.worldState.registerEntity({ id: entityId, kind: 'project', name: `Campaign project ${entityIndex}`, source: 'synthetic benchmark fixture', reviewStatus: 'accepted' });
    for (let factIndex = 0; factIndex < 10; factIndex++) {
      engine.worldState.addFact({
        id: `fact:context-bench-${entityIndex}-${factIndex}`,
        subjectId: entityId,
        predicate: `MILESTONE_${factIndex}`,
        object: `verified milestone ${factIndex} for project ${entityIndex}`,
        kind: 'project',
        validFrom: createdAt + factIndex,
        source: 'synthetic benchmark fixture',
        assertion: 'canon',
      });
    }
  }
  const options = { maxItems: 16, maxEpisodes: 0, includeEpisodes: false, includeTimelineContext: false, tokenBudget: 6000, session: false };
  if (G.gc) G.gc();
  const heapBefore = G.process?.memoryUsage?.().heapUsed;
  const coldStart = benchmarkNow();
  const cold = engine.buildContext('Dawnbreaker', options);
  const coldMs = benchmarkNow() - coldStart;
  for (let warmup = 0; warmup < 2; warmup++) engine.buildContext('Dawnbreaker', options);
  const samples: number[] = [];
  let latest = cold;
  for (let iteration = 0; iteration < 9; iteration++) {
    const started = benchmarkNow();
    latest = engine.buildContext('Dawnbreaker', options);
    samples.push(benchmarkNow() - started);
  }
  samples.sort((a, b) => a - b);
  if (G.gc) G.gc();
  const heapAfter = G.process?.memoryUsage?.().heapUsed;
  const heapDelta = G.gc && typeof heapBefore === 'number' && typeof heapAfter === 'number'
    ? `, post-GC heap delta ${((heapAfter - heapBefore) / 1048576).toFixed(1)} MB`
    : ', heap delta unavailable (run with --expose-gc)';
  console.log(`buildContext ${memoryCount} memories + 320 world facts: cold ${coldMs.toFixed(2)} ms; warm median ${percentile(samples, 0.5).toFixed(2)} ms; p90 ${percentile(samples, 0.9).toFixed(2)} ms; candidates ${latest.candidatesConsidered}; selected ${latest.items.length}; tokens ${latest.tokensUsed}/${options.tokenBudget}${heapDelta}`);
  check(`context benchmark ${memoryCount}: token budget respected`, latest.tokensUsed <= options.tokenBudget);
  check(`context benchmark ${memoryCount}: item cap respected`, latest.items.length <= options.maxItems);
  check(`context benchmark ${memoryCount}: source-backed results returned`, latest.items.length > 0 && latest.memoryBlock.length > 0);
}

console.log(`\n${fails === 0 ? 'ALL CHECKS PASSED' : fails + ' CHECK(S) FAILED'}`);
