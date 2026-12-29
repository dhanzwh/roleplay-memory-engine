/**
 * Demo + self-test. Run with:  npx tsx lorebookSearch.demo.ts
 * (add --expose-gc for accurate memory numbers: node --expose-gc --import tsx lorebookSearch.demo.ts)
 */
import { LorebookSearch, Chunk, SearchInfo } from './lorebookSearch';
import { parseStamps, parseTimeRefs, splitLorebook, dayNum, estimateTokens } from './scene';
import { planContext, ChatMessage } from './contextPlanner';
import { RoleplayMemoryEngine } from './roleplayMemoryEngine';
import { searchCatalogBM25F, searchRoleplayHybrid } from './hybridRetrieval';
import type { LorebookCatalog } from './entityCatalog';
import { RoleplayKnowledgeGraph } from './knowledgeGraph';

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
console.log('\n=== 5. Roleplay memory context + retrieval benchmarks ===');
const benchmarkEnv = (G.process?.env ?? {}) as Record<string, string | undefined>;
const parsePositiveInteger = (value: string | undefined, fallback: number, maximum: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
};
const parseScaleList = (value: string | undefined): number[] => {
  if (!value?.trim()) return [250, 1000, 2500];
  const parsed = value.split(',').map(part => Number(part.trim())).filter(value => Number.isInteger(value) && value > 0 && value <= 10000);
  return [...new Set(parsed)].sort((a, b) => a - b);
};
const benchmarkScales = parseScaleList(benchmarkEnv.RPME_BENCH_SCALES);
const benchmarkWarmups = Math.min(10, Math.max(0, Number(benchmarkEnv.RPME_BENCH_WARMUPS) || 2));
const benchmarkIterations = parsePositiveInteger(benchmarkEnv.RPME_BENCH_ITERATIONS, 9, 100);
const benchmarkQueries = (benchmarkEnv.RPME_BENCH_QUERIES ?? 'Dawnbreaker expedition archive|Dawnbreaker witness inventory|Dawnbreaker campaign chronology')
  .split('|').map(query => query.trim()).filter(Boolean).slice(0, 12);
const benchmarkNow = () => typeof G.performance?.now === 'function' ? G.performance.now() : Date.now();
const percentile = (values: number[], p: number) => values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
const benchmarkResults: Array<Record<string, unknown>> = [];
console.log(`runtime Node ${G.process?.versions?.node ?? 'unknown'}; scales ${benchmarkScales.join(',')}; warm-up ${benchmarkWarmups}; measured iterations/query ${benchmarkIterations}`);
console.log(`queries: ${benchmarkQueries.join(' || ')}`);
console.log('config: RPME_BENCH_SCALES=250,1000,2500; RPME_BENCH_QUERIES=query|query; RPME_BENCH_WARMUPS=2; RPME_BENCH_ITERATIONS=9');

function measureQuerySet<T>(
  label: string,
  scale: number,
  queries: string[],
  run: (query: string) => T,
  describe: (result: T) => string,
): T | undefined {
  const samples: number[] = [];
  let coldMs = 0;
  let latest: T | undefined;
  for (const query of queries) {
    let started = benchmarkNow();
    latest = run(query);
    const elapsed = benchmarkNow() - started;
    if (coldMs === 0) coldMs = elapsed;
    for (let warmup = 0; warmup < benchmarkWarmups; warmup++) latest = run(query);
    for (let iteration = 0; iteration < benchmarkIterations; iteration++) {
      started = benchmarkNow();
      latest = run(query);
      samples.push(benchmarkNow() - started);
    }
  }
  samples.sort((a, b) => a - b);
  const row = {
    label,
    scale,
    queryCount: queries.length,
    warmupsPerQuery: benchmarkWarmups,
    iterationsPerQuery: benchmarkIterations,
    samples: samples.length,
    coldMs: Number(coldMs.toFixed(3)),
    medianMs: Number(percentile(samples, 0.5).toFixed(3)),
    p90Ms: Number(percentile(samples, 0.9).toFixed(3)),
    p95Ms: Number(percentile(samples, 0.95).toFixed(3)),
    summary: latest === undefined ? '' : describe(latest),
  };
  benchmarkResults.push(row);
  console.log(`${label} ${scale}: cold ${row.coldMs.toFixed(2)} ms; warm median ${row.medianMs.toFixed(2)} ms; p90 ${row.p90Ms.toFixed(2)} ms; p95 ${row.p95Ms.toFixed(2)} ms; ${row.summary}`);
  return latest;
}

for (const memoryCount of benchmarkScales) {
  const engine = new RoleplayMemoryEngine();
  const createdAt = Date.UTC(2024, 0, 1);
  const duplicateText = 'The Dawnbreaker expedition was recorded at the northern archive with a verified witness and supply ledger.';
  for (let i = 0; i < memoryCount; i++) {
    const duplicate = i % 20 === 0;
    const access = duplicate
      ? { visibility: 'private' as const, knownBy: ['character:nadia'] }
      : i % 10 < 7
        ? { visibility: 'public' as const }
        : i % 10 < 9
          ? { visibility: 'private' as const, knownBy: ['character:nadia'] }
          : { visibility: 'private' as const, knownBy: ['character:kael'] };
    engine.ingest({
      id: `context-bench-source-${i}`,
      sourceType: 'immutable-lorebook',
      kind: 'canon',
      reviewStatus: i % 31 === 0 && !duplicate ? 'candidate' : 'accepted',
      createdAt: createdAt + i,
      segmentRecords: false,
      text: duplicate
        ? duplicateText
        : `Campaign record ${i}: Kael documented ledger entry ${i}, including the archive witness and the expedition's verified supply inventory. ${i % 25 === 0 ? 'The Dawnbreaker expedition was confirmed in this source.' : 'Routine expedition records were confirmed in this source.'} The record remains part of the campaign's source-backed history.`,
      tags: duplicate ? [] : ['campaign-archive', i % 25 === 0 ? 'dawnbreaker' : 'routine'],
      access,
    });
  }

  const episodeCount = Math.max(20, Math.floor(memoryCount / 10));
  for (let episodeIndex = 0; episodeIndex < episodeCount; episodeIndex++) {
    const episodeAccess = episodeIndex % 10 < 7
      ? { visibility: 'public' as const }
      : episodeIndex % 10 < 9
        ? { visibility: 'private' as const, knownBy: ['character:nadia'] }
        : { visibility: 'private' as const, knownBy: ['character:kael'] };
    engine.recordEpisode({
      id: `episode:context-bench-${episodeIndex}`,
      kind: episodeIndex % 3 === 0 ? 'journey' : 'milestone',
      title: `Dawnbreaker expedition archive event ${episodeIndex}`,
      placeName: `Northern archive sector ${episodeIndex % 12}`,
      purpose: 'verify the Dawnbreaker expedition records',
      occasion: episodeIndex % 2 === 0 ? 'archive review' : 'supply inventory',
      participants: ['character:nadia'],
      startTime: createdAt + episodeIndex * 86400000,
      storyTime: createdAt + episodeIndex * 86400000,
      status: episodeIndex % 13 === 0 ? 'planned' : 'completed',
      reviewStatus: episodeIndex % 29 === 0 ? 'candidate' : 'accepted',
      access: episodeAccess,
      confidence: 1,
      tags: ['Dawnbreaker', 'expedition', 'archive'],
      sourceRefs: [`synthetic-episode-source-${episodeIndex}`],
      sourceMemoryIds: [],
      createdAt: createdAt + episodeIndex * 86400000,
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

  const baseOptions = { maxItems: 16, maxEpisodes: 0, includeEpisodes: false, includeTimelineContext: false, tokenBudget: 6000, session: false };
  if (G.gc) G.gc();
  const heapBefore = G.process?.memoryUsage?.().heapUsed;
  const simpleResult = measureQuerySet(
    'buildContext/simple',
    memoryCount,
    benchmarkQueries,
    query => engine.buildContext(query, baseOptions),
    result => `candidates ${result.candidatesConsidered}; selected ${result.items.length}; tokens ${result.tokensUsed}/${baseOptions.tokenBudget}`,
  );
  check(`context benchmark ${memoryCount}: simple context respects token budget`, Boolean(simpleResult && simpleResult.tokensUsed <= baseOptions.tokenBudget));
  check(`context benchmark ${memoryCount}: simple context returns source records`, Boolean(simpleResult && simpleResult.items.length > 0));

  const strictOptions = {
    maxItems: 16,
    maxEpisodes: 12,
    includeEpisodes: true,
    includeTimelineContext: false,
    tokenBudget: 6000,
    session: false,
    strictKnowledge: true,
    perspectiveCharacterIds: ['character:nadia'],
  };
  const strictResult = measureQuerySet(
    'buildContext/strict-episodes',
    memoryCount,
    benchmarkQueries,
    query => engine.buildContext(query, strictOptions),
    result => `memory candidates ${result.candidatesConsidered}; selected ${result.items.length}; episodes ${result.episodeCandidatesConsidered}/${result.episodeItems.length}; tokens ${result.tokensUsed}/${strictOptions.tokenBudget}`,
  );
  const strictMemorySearchOptions = { strictKnowledge: true, perspectiveCharacterIds: ['character:nadia'] };
  const strictMemoryHits = measureQuerySet(
    'search/memory-strict',
    memoryCount,
    benchmarkQueries,
    query => engine.search(query, strictMemorySearchOptions),
    hits => `eligible hits ${hits.length}`,
  );
  check(`memory search benchmark ${memoryCount}: strict knowledge gate returns permitted hits only`, Boolean(strictMemoryHits && strictMemoryHits.every(hit => hit.memory.reviewStatus === 'accepted' && (hit.memory.access.visibility === 'public' || hit.memory.access.knownBy?.includes('character:nadia')))));

  const strictEpisodeOptions = {
    perspectiveCharacterIds: ['character:nadia'],
    strictKnowledge: true,
    limit: 12,
  };
  const strictEpisodeHits = measureQuerySet(
    'search/episodes-strict',
    memoryCount,
    benchmarkQueries,
    query => engine.episodes.search({ ...strictEpisodeOptions, query }),
    hits => `eligible episodes ${hits.length}`,
  );
  check(`episode search benchmark ${memoryCount}: strict knowledge gate returns permitted events only`, Boolean(strictEpisodeHits && strictEpisodeHits.every(hit => hit.episode.reviewStatus === 'accepted' && (hit.episode.access.visibility === 'public' || hit.episode.access.knownBy?.includes('character:nadia')))));

  const selectedMemories = strictResult?.items.map(item => engine.get(item.id)).filter(Boolean) ?? [];
  const selectedEpisodes = strictResult?.episodeItems.map(item => engine.episodes.get(item.id)).filter(Boolean) ?? [];
  check(`context benchmark ${memoryCount}: strict memory gate excludes unknown/candidate records`, selectedMemories.every(record => record?.reviewStatus === 'accepted' && (record.access.visibility === 'public' || record.access.knownBy?.includes('character:nadia'))));
  check(`context benchmark ${memoryCount}: strict episode gate excludes unknown/candidate events`, selectedEpisodes.every(episode => episode?.reviewStatus === 'accepted' && (episode.access.visibility === 'public' || episode.access.knownBy?.includes('character:nadia'))));
  check(`context benchmark ${memoryCount}: strict context respects shared token budget`, Boolean(strictResult && strictResult.tokensUsed <= strictOptions.tokenBudget));
  check(`context benchmark ${memoryCount}: distinct episodes are exercised`, Boolean(strictResult && strictResult.episodeCandidatesConsidered > 0 && strictResult.episodeItems.length > 0));

  const catalogCount = Math.min(512, Math.max(32, Math.floor(memoryCount / 4)));
  const catalog: LorebookCatalog = {
    characters: Array.from({ length: catalogCount }, (_, index) => ({
      id: `character:catalog-${index}`,
      name: `Archive specialist ${index}`,
      aliases: [`Specialist ${index}`],
      role: index % 16 === 0 ? 'Dawnbreaker expedition archivist' : 'Campaign operations specialist',
      relationships: [`works with archive team ${index % 12}`],
      facts: index % 16 === 0
        ? ['Verified the Dawnbreaker expedition ledger and northern archive witness records.']
        : [`Maintains campaign supply inventory record ${index}.`],
      source: 'synthetic benchmark fixture',
      confidence: 1,
    })),
    assets: [],
    warnings: [],
    stats: { characters: catalogCount, assets: 0, bytes: catalogCount * 180, lines: catalogCount * 4 },
  };
  const graph = new RoleplayKnowledgeGraph(catalog);
  const lexical = engine.index.searchEngine;
  const bm25fResult = measureQuerySet(
    'searchCatalogBM25F',
    memoryCount,
    benchmarkQueries,
    query => searchCatalogBM25F(catalog, query, { limit: 16 }),
    hits => `catalog ${catalogCount}; hits ${hits.length}`,
  );
  check(`BM25F benchmark ${memoryCount}: structured catalog results returned`, Boolean(bm25fResult && bm25fResult.length > 0));
  const hybridResult = measureQuerySet(
    'searchRoleplayHybrid',
    memoryCount,
    benchmarkQueries,
    query => searchRoleplayHybrid(lexical, catalog, query, { graph, limit: 20, pool: 120, rerankPool: 80, session: false }),
    result => `catalog ${catalogCount}; BM25F entities ${result.entities.length}; fused ${result.debug.fusedCandidates}; hits ${result.hits.length}`,
  );
  check(`hybrid benchmark ${memoryCount}: fused retrieval results returned`, Boolean(hybridResult && hybridResult.hits.length > 0));

  if (G.gc) G.gc();
  const heapAfter = G.process?.memoryUsage?.().heapUsed;
  const heapDelta = G.gc && typeof heapBefore === 'number' && typeof heapAfter === 'number'
    ? `post-GC heap delta ${((heapAfter - heapBefore) / 1048576).toFixed(1)} MB`
    : 'heap delta unavailable (run with --expose-gc)';
  console.log(`campaign ${memoryCount}: ${episodeCount} episodes; 32 entities; 320 world facts; ${heapDelta}`);
}

console.log('BENCHMARK_JSON ' + JSON.stringify(benchmarkResults));
console.log(`\n${fails === 0 ? 'ALL CHECKS PASSED' : fails + ' CHECK(S) FAILED'}`);
