/**
 * scene.ts — time, place and scene awareness for roleplay lorebooks.
 *
 * Understands headers like:
 *   "Minggu, 26 Desember 2024 | JW Marriott Medan, Grand Hall"
 *   "[Thursday, December 26, 2024 19:30 | Grand Hall, JW Marriott Medan]"
 *   "26/12/2024 • Warung Kopi Tuku"
 * in Indonesian and English, and relative time words in the user's message
 * ("kemarin", "3 hari lalu", "minggu lalu", "yesterday", "two weeks ago").
 *
 * Weekday names are read but never validated: in-story calendars are often
 * fictional (26 Dec 2024 was a Thursday in real life, but a story may say Minggu).
 */

import { fold, tokenize, containsKey } from './lang';

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export interface PlaceKey {
  /** Folded venue (first part of the place), e.g. "jw marriott medan". */
  venue: string;
  vtoks: Set<string>;
  /** Folded sub-location (second part), e.g. "grand hall". */
  sub: string;
  /** All folded tokens of the whole place string. */
  ptoks: Set<string>;
}

export interface Stamp extends PlaceKey {
  /** Days since 1970-01-01 (fractional when a time of day is given). null if the year is unknown. */
  t: number | null;
  hasTime: boolean;
  /** Place hierarchy as written, e.g. ["JW Marriott Medan", "Grand Hall"]. */
  place: string[];
  raw: string;
  /** Span of the whole header in the source text. */
  start: number;
  end: number;
  /** Span of the date (+ time) part only; stripped from the search index. */
  dateStart: number;
  dateEnd: number;
}

export interface TimeRef {
  t: number;
  sigma: number;
  kind: string;
}

/** A date mentioned as an intention/schedule, not as an event that happened. */
export interface PlannedDateRef {
  t: number | null;
  raw: string;
  start: number;
  end: number;
}

export interface SimpleMessage {
  text: string;
  role?: string;
}

// ----------------------------------------------------------------------------
// Dates
// ----------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  januari: 1, january: 1, jan: 1,
  februari: 2, pebruari: 2, february: 2, feb: 2,
  maret: 3, march: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, june: 6, jun: 6,
  juli: 7, july: 7, jul: 7,
  agustus: 8, august: 8, agus: 8, agu: 8, agt: 8, aug: 8,
  september: 9, sept: 9, sep: 9,
  oktober: 10, october: 10, okt: 10, oct: 10,
  november: 11, nopember: 11, nov: 11,
  desember: 12, december: 12, des: 12, dec: 12,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const WD_ALT =
  "senin|selasa|rabu|kamis|jum'?at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun";

const RE_DMY = new RegExp(
  `(?:\\b(?:${WD_ALT})\\.?,?\\s+)?\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_ALT})\\b\\.?(?:,?\\s*(\\d{4})\\b)?`,
  'gi',
);
const RE_MDY = new RegExp(
  `(?:\\b(?:${WD_ALT})\\.?,?\\s+)?\\b(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
  'gi',
);
const RE_NUM = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/g;
const RE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const RE_TIME = /^[\s,|@\-\u2013\u2014]*(?:pukul|jam|at|pk\.?)?\s*(\d{1,2})[:.](\d{2})(?!\d)\s*(am|pm)?\s*(?:wib|wita|wit|utc|gmt)?/i;
const RE_PREFIX_OK = /^[\s\[\(\*_#>\-\u2022|]*(?:(?:tanggal|date|waktu|time|when|hari)[\s:\/]*)*$/i;

export function dayNum(y: number, m: number, d: number): number | null {
  if (y < 1000 || y > 9999) return null;
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return ms / 86400000;
}

interface RawDate {
  index: number;
  end: number;
  y: number | null;
  m: number;
  d: number;
}

function findDates(text: string): RawDate[] {
  const out: RawDate[] = [];
  for (const m of text.matchAll(RE_DMY)) {
    out.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, y: m[3] ? +m[3] : null, m: MONTHS[m[2].toLowerCase()], d: +m[1] });
  }
  for (const m of text.matchAll(RE_MDY)) {
    out.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, y: +m[3], m: MONTHS[m[1].toLowerCase()], d: +m[2] });
  }
  for (const m of text.matchAll(RE_ISO)) {
    out.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, y: +m[1], m: +m[2], d: +m[3] });
  }
  for (const m of text.matchAll(RE_NUM)) {
    let d = +m[1];
    let mo = +m[2];
    if (d <= 12 && mo > 12) [d, mo] = [mo, d]; // mm/dd/yyyy
    out.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, y: +m[3], m: mo, d });
  }
  out.sort((a, b) => a.index - b.index || b.end - a.end);
  const res: RawDate[] = [];
  let last = -1;
  for (const r of out) {
    if (r.index < last) continue;
    if (r.m < 1 || r.m > 12 || r.d < 1 || r.d > 31) continue;
    res.push(r);
    last = r.end;
  }
  return res;
}

// ----------------------------------------------------------------------------
// Places
// ----------------------------------------------------------------------------

function placeKeyOf(parts: string[]): PlaceKey {
  const vt = tokenize(parts[0] ?? '');
  const st = tokenize(parts[1] ?? '');
  const all = new Set<string>();
  for (const p of parts) for (const t of tokenize(p)) all.add(t);
  return { venue: vt.join(' '), vtoks: new Set(vt), sub: st.join(' '), ptoks: all };
}

function cleanPlace(s: string): string {
  return s
    .replace(/^[\s\[\(\*_"'\u201C\u2018]+/, '')
    .replace(/[\s\]\)\*_"'\u201D\u2019.]+$/, '')
    .trim();
}

function jac(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Similarity of two places, 0..1. Same venue = 0.8 (+0.2 if the sub-location matches too). */
export function placeSim(a: PlaceKey, b: PlaceKey): number {
  if (!a.venue || !b.venue) return 0;
  let venue = 0;
  if (a.venue === b.venue) venue = 1;
  else {
    const j = jac(a.vtoks, b.vtoks);
    venue = j >= 0.5 ? j : 0;
  }
  const subBonus = a.sub && b.sub && a.sub === b.sub ? 0.2 : 0;
  const strict = venue > 0 ? 0.8 * venue + subBonus : 0;
  const loose = 0.6 * jac(a.ptoks, b.ptoks);
  return Math.min(1, Math.max(strict, loose));
}

// ----------------------------------------------------------------------------
// Header parsing
// ----------------------------------------------------------------------------

/**
 * Finds scene headers: a date at the START of a line, optionally followed by a
 * time and a place ("... | Place, Sub-place"). Dates in the middle of a sentence
 * are not headers.
 */
export function parseStamps(text: string, o: { max?: number; defaultYear?: number | null } = {}): Stamp[] {
  const max = o.max ?? 4;
  const dates = findDates(text);
  if (!dates.length) return [];
  const out: Stamp[] = [];
  for (const dt of dates) {
    if (out.length >= max) break;
    const ls = dt.index === 0 ? 0 : text.lastIndexOf('\n', dt.index - 1) + 1;
    const prefix = text.slice(ls, dt.index);
    if (!RE_PREFIX_OK.test(prefix)) continue;

    const y = dt.y ?? o.defaultYear ?? null;
    let t = y !== null ? dayNum(y, dt.m, dt.d) : null;
    let dateEnd = dt.end;
    let hasTime = false;
    const tm = RE_TIME.exec(text.slice(dt.end, dt.end + 32));
    if (tm) {
      let h = +tm[1];
      const mi = +tm[2];
      const ap = tm[3]?.toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (h <= 23 && mi <= 59) {
        if (t !== null) t += (h * 60 + mi) / 1440;
        hasTime = true;
        dateEnd = dt.end + tm[0].length;
      }
    }

    let le = text.indexOf('\n', dateEnd);
    if (le < 0) le = text.length;
    const right = text.slice(dateEnd, le);
    let placeStr = '';
    let end = dateEnd;
    const mr = /^\s*([|\u2022\u00B7@:]|[\-\u2013\u2014,])\s*(.+)$/.exec(right);
    if (mr) {
      const sep = mr[1];
      const body = mr[2];
      const words = body.trim().split(/\s+/).length;
      const strong = sep === '|' || sep === '\u2022' || sep === '\u00B7' || sep === '@' || sep === ':';
      if (strong ? words <= 14 : words <= 7 && !/[.!?]$/.test(body.trim())) {
        placeStr = cleanPlace(body);
        end = le;
      }
    } else {
      const ml = /^[\s\[\(\*_#>]*(.+?)\s*[|\u2022\u00B7@]\s*$/.exec(prefix);
      if (ml && ml[1].split(/\s+/).length <= 10) placeStr = cleanPlace(ml[1]);
    }
    if (placeStr.length > 120) placeStr = '';

    const parts = placeStr
      ? placeStr.split(/\s*[,;\/]\s*/).map(cleanPlace).filter(Boolean).slice(0, 4)
      : [];
    if (t === null && !parts.length) continue;
    const pk = placeKeyOf(parts);
    out.push({
      ...pk,
      t,
      hasTime,
      place: parts,
      raw: text.slice(ls + (prefix.length - prefix.trimStart().length), end).trim(),
      start: dt.index,
      end,
      dateStart: dt.index,
      dateEnd,
    });
  }
  return out;
}

/** Removes the date/time part of headers so day and month words don't pollute keyword search. */
export function stripDates(text: string, stamps: Stamp[]): string {
  if (!stamps.length) return text;
  const spans = stamps.map((s) => [s.dateStart, s.dateEnd] as const).sort((a, b) => a[0] - b[0]);
  let out = '';
  let pos = 0;
  for (const [a, b] of spans) {
    if (a < pos) continue;
    out += text.slice(pos, a) + ' ';
    pos = b;
  }
  return out + text.slice(pos);
}

// ----------------------------------------------------------------------------
// Scene tracking (what is the story's "now"?)
// ----------------------------------------------------------------------------

function lastStamp(text: string, defaultYear?: number | null): Stamp | null {
  const st = parseStamps(text, { max: 8, defaultYear });
  for (let i = st.length - 1; i >= 0; i--) if (st[i].t !== null || st[i].venue) return st[i];
  return null;
}

/**
 * Current scene = newest header in recent messages (AI messages first).
 * `boundary` is the index of the newest message that belongs to an EARLIER
 * scene (different place or more than a day apart), or -1 if there is none.
 */
export function trackScene(
  messages: SimpleMessage[],
  o: { scan?: number; defaultYear?: number | null; scene?: Stamp | null } = {},
): { scene: Stamp | null; boundary: number } {
  const scan = o.scan ?? 16;
  const lo = Math.max(0, messages.length - scan);
  const per: (Stamp | null)[] = [];
  for (let i = lo; i < messages.length; i++) per.push(lastStamp(messages[i].text, o.defaultYear));
  let scene: Stamp | null | undefined = o.scene;
  if (scene === undefined) {
    scene = null;
    for (const pass of [0, 1]) {
      for (let i = messages.length - 1; i >= lo && !scene; i--) {
        if (pass === 0 && messages[i].role !== 'assistant') continue;
        scene = per[i - lo];
      }
      if (scene) break;
    }
  }
  if (!scene) return { scene: null, boundary: -1 };
  let boundary = -1;
  for (let i = messages.length - 1; i >= lo; i--) {
    const s = per[i - lo];
    if (!s) continue;
    const samePlace = !scene.venue || !s.venue || placeSim(s, scene) >= 0.5;
    const sameTime = scene.t === null || s.t === null || Math.abs(s.t - scene.t) <= 1;
    if (!(samePlace && sameTime)) {
      boundary = i;
      break;
    }
  }
  if (boundary >= 0) {
    // Messages without a header that sit between the old scene and the first
    // message of the new one (e.g. the user's "Aku pergi.") still belong to the old scene.
    for (let j = boundary + 1; j < messages.length; j++) {
      if (j >= lo && per[j - lo]) {
        boundary = j - 1;
        break;
      }
    }
  }
  return { scene, boundary };
}

// ----------------------------------------------------------------------------
// Time references in the user's message
// ----------------------------------------------------------------------------

const NUMW: Record<string, number> = {
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, duabelas: 12,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, a: 1, an: 1,
};
const UNIT: Record<string, number> = {
  hari: 1, day: 1, minggu: 7, pekan: 7, week: 7, bulan: 30, month: 30, tahun: 365, year: 365,
};
const NUM_ALT = '\\d{1,3}|' + Object.keys(NUMW).sort((a, b) => b.length - a.length).join('|');

const P_ID1 = new RegExp(`\\b(${NUM_ALT})\\s*(hari|minggu|pekan|bulan|tahun)\\s+(?:yang\\s+)?(?:lalu|lewat|sebelumnya|silam)\\b`, 'g');
const P_ID2 = /\bse(hari|minggu|pekan|bulan|tahun)\s+(?:yang\s+)?(?:lalu|lewat|sebelumnya|silam)\b/g;
const P_ID3 = /\b(minggu|pekan|bulan|tahun)\s+(?:yang\s+)?(?:lalu|lewat)\b/g;
const P_EN1 = new RegExp(`\\b(${NUM_ALT})\\s+(day|week|month|year)s?\\s+ago\\b`, 'g');
const P_EN2 = /\blast\s+(week|month|year)\b/g;
const P_WORDS: [RegExp, number][] = [
  [/\bkemarin\s+lusa\b/g, 2],
  [/\b(?:the\s+)?day\s+before\s+yesterday\b/g, 2],
  [/\b(?:tadi\s+malam|semalam|last\s+night)\b/g, 0.6],
  [/\bkemarin\b/g, 1],
  [/\byesterday\b/g, 1],
];

function unitDays(u: string): number {
  return UNIT[u] ?? 1;
}

// Planning language is deliberately kept separate from scene-header parsing.
// These phrases indicate that the date is an intention or a scheduled future
// event, not proof that the scene has already occurred.
const PLANNING_CUE = /\b(?:berencana(?:\s+untuk)?|rencana(?:nya)?|merencanakan|direncanakan|ingin|mau|bakal|akan|menjadwalkan|dijadwalkan|planning\s+to|plan(?:s)?\s+to|plan(?:s)?\s+on|intend(?:s)?\s+to|intended\s+to|going\s+to|scheduled\s+to|scheduled\s+for|book(?:ed)?\s+for|will)\b/i;

function isPlannedDate(text: string, start: number, end: number): boolean {
  const leftBoundary = Math.max(
    text.lastIndexOf('\n', start - 1),
    text.lastIndexOf('.', start - 1),
    text.lastIndexOf('!', start - 1),
    text.lastIndexOf('?', start - 1),
    text.lastIndexOf(';', start - 1),
  ) + 1;
  const rightCandidates = [
    text.indexOf('\n', end), text.indexOf('.', end), text.indexOf('!', end),
    text.indexOf('?', end), text.indexOf(';', end),
  ].filter((n) => n >= 0);
  const rightBoundary = rightCandidates.length ? Math.min(...rightCandidates) : text.length;
  const sentenceStart = Math.max(leftBoundary, start - 180);
  const sentence = text.slice(sentenceStart, rightBoundary);
  return PLANNING_CUE.test(sentence);
}

/**
 * Extract dates that occur in planning language. These are intentionally not
 * returned as ordinary historical TimeRefs, preventing a vacation plan from
 * pulling/boosting a scene as if it were an event that already happened.
 */
export function parsePlannedDates(text: string, defaultYear?: number | null): PlannedDateRef[] {
  const out: PlannedDateRef[] = [];
  for (const d of findDates(text)) {
    if (!isPlannedDate(text, d.index, d.end)) continue;
    const y = d.y ?? defaultYear ?? null;
    out.push({
      t: y === null ? null : dayNum(y, d.m, d.d),
      raw: text.slice(d.index, d.end),
      start: d.index,
      end: d.end,
    });
  }
  return out;
}

/**
 * Past time references in the message, resolved against the story's "now".
 * Future words (besok, tomorrow) are ignored: nothing in the lorebook can be
 * from the future of the current scene.
 */
export function parseTimeRefs(text: string, nowT: number | null, defaultYear?: number | null): TimeRef[] {
  const refs: TimeRef[] = [];
  const f = fold(text);
  const used: [number, number][] = [];
  const free = (a: number, b: number) => used.every(([x, y]) => b <= x || a >= y);
  const addRel = (a: number, b: number, days: number, kind: string) => {
    if (nowT === null || !free(a, b)) return;
    used.push([a, b]);
    refs.push({ t: nowT - days, sigma: Math.min(120, Math.max(0.8, 0.3 * days)), kind });
  };
  const num = (s: string) => (/^\d+$/.test(s) ? +s : NUMW[s] ?? 1);

  for (const m of f.matchAll(P_ID1)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, num(m[1]) * unitDays(m[2]), 'rel');
  for (const m of f.matchAll(P_ID2)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, unitDays(m[1]), 'rel');
  for (const m of f.matchAll(P_ID3)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, unitDays(m[1]), 'rel');
  for (const m of f.matchAll(P_EN1)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, num(m[1]) * unitDays(m[2]), 'rel');
  for (const m of f.matchAll(P_EN2)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, unitDays(m[1]), 'rel');
  for (const [re, days] of P_WORDS) {
    for (const m of f.matchAll(re)) addRel(m.index ?? 0, (m.index ?? 0) + m[0].length, days, 'rel');
  }

  // Explicit dates anywhere in the message ("26 Desember", "20 Dec 2024").
  // Dates in planning clauses are handled by parsePlannedDates(), not treated
  // as timestamps for already-occurred events.
  for (const d of findDates(text)) {
    if (isPlannedDate(text, d.index, d.end)) continue;
    let y = d.y;
    if (y === null) {
      const ref = nowT !== null ? new Date(nowT * 86400000).getUTCFullYear() : defaultYear ?? null;
      if (ref === null) continue;
      y = ref;
      let t = dayNum(y, d.m, d.d);
      if (t !== null && nowT !== null && t > nowT + 1) t = dayNum(y - 1, d.m, d.d);
      if (t !== null) refs.push({ t, sigma: 0.8, kind: 'date' });
    } else {
      const t = dayNum(y, d.m, d.d);
      if (t !== null) refs.push({ t, sigma: 0.8, kind: 'date' });
    }
  }
  return refs;
}

/** Human label for "how long ago", in Indonesian or English. */
export function relLabel(daysAgo: number, lang: 'id' | 'en' = 'id'): string {
  const id = lang === 'id';
  if (daysAgo < -0.5) return id ? 'setelah adegan sekarang' : 'after the current scene';
  if (daysAgo < 0.08) return id ? 'baru saja' : 'just now';
  if (daysAgo < 0.9) return id ? 'hari ini' : 'earlier today';
  if (daysAgo < 1.9) return id ? 'kemarin' : 'yesterday';
  if (daysAgo < 14) return id ? `${Math.round(daysAgo)} hari lalu` : `${Math.round(daysAgo)} days ago`;
  if (daysAgo < 60) return id ? `${Math.round(daysAgo / 7)} minggu lalu` : `${Math.round(daysAgo / 7)} weeks ago`;
  if (daysAgo < 700) return id ? `${Math.round(daysAgo / 30)} bulan lalu` : `${Math.round(daysAgo / 30)} months ago`;
  return id ? `${Math.round(daysAgo / 365)} tahun lalu` : `${Math.round(daysAgo / 365)} years ago`;
}

// ----------------------------------------------------------------------------
// Tokens and lorebook splitting
// ----------------------------------------------------------------------------

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af\u0e00-\u0e7f]/g;

/** Cheap token estimate for Indonesian/English (~3.4 chars per token). Pass your real tokenizer when you have one. */
export function estimateTokens(s: string): number {
  if (!s) return 0;
  const cjk = (s.match(CJK_RE) ?? []).length;
  return Math.ceil((s.length - cjk) / 3.4 + cjk);
}

export interface RawChunk {
  id: string;
  text: string;
  order: number;
}

/** Split pathological unpunctuated text while respecting the supplied tokenizer. */
function splitOversizedText(text: string, maxTokens: number, count: (s: string) => number): string[] {
  const source = text.trim();
  if (!source) return [];
  if (count(source) <= maxTokens) return [source];

  const out: string[] = [];
  let rest = source;
  while (rest && count(rest) > maxTokens) {
    const chars = Array.from(rest);
    let lo = 1;
    let hi = chars.length;
    let best = 0;
    // Find the longest prefix that stays within the actual token limit.
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const candidate = chars.slice(0, mid).join('');
      if (count(candidate) <= maxTokens) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best === 0) best = 1; // A single over-sized code point is indivisible.

    let cut = best;
    const prefix = chars.slice(0, best).join('');
    const whitespace = Math.max(prefix.lastIndexOf(' '), prefix.lastIndexOf('\n'), prefix.lastIndexOf('\t'));
    if (whitespace >= Math.floor(best * 0.6)) cut = Math.max(1, Array.from(prefix.slice(0, whitespace)).length);

    const piece = chars.slice(0, cut).join('').trim();
    if (piece) out.push(piece);
    rest = chars.slice(cut).join('').trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Splits a huge plain-text lorebook into search-sized chunks. Scene headers
 * start new chunks, and long scenes are split at paragraph / sentence ends with
 * the header repeated, so EVERY chunk carries its own date and place.
 */
export function splitLorebook(
  text: string,
  o: {
    targetTokens?: number;
    maxTokens?: number;
    repeatHeader?: boolean;
    idPrefix?: string;
    countTokens?: (s: string) => number;
    defaultYear?: number | null;
  } = {},
): RawChunk[] {
  const target = o.targetTokens ?? 220;
  const maxTok = o.maxTokens ?? 320;
  const repeat = o.repeatHeader !== false;
  const prefix = o.idPrefix ?? 'lb';
  const count = o.countTokens ?? estimateTokens;

  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  interface Block {
    header: string;
    body: string[];
  }
  const blocks: Block[] = [{ header: '', body: [] }];
  for (const line of lines) {
    const tl = line.trim();
    if (tl.length > 0 && tl.length <= 200 && /\d/.test(tl)) {
      const st = parseStamps(tl, { max: 1, defaultYear: o.defaultYear });
      if (st.length && st[0].start <= 8) {
        blocks.push({ header: tl, body: [] });
        continue;
      }
    }
    blocks[blocks.length - 1].body.push(line);
  }

  const out: RawChunk[] = [];
  let n = 0;
  const push = (header: string, body: string) => {
    const b = body.trim();
    if (!b && !header) return;
    out.push({ id: `${prefix}${n}`, text: header ? `${header}\n${b}` : b, order: n });
    n++;
  };

  for (const blk of blocks) {
    const paras = blk.body.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) {
      if (blk.header) push(blk.header, '');
      continue;
    }
    const hTok = blk.header && repeat ? count(blk.header) : 0;
    const bodyLimit = Math.max(1, maxTok - hTok);
    let cur = '';
    let curTok = hTok;
    let first = true;
    const flush = () => {
      if (!cur.trim()) return;
      push(first || repeat ? blk.header : '', cur);
      first = false;
      cur = '';
      curTok = hTok;
    };
    const pieces: string[] = [];
    for (const p of paras) {
      if (count(p) <= bodyLimit) {
        pieces.push(p);
        continue;
      }
      const sents = p.match(/[^.!?\n]+[.!?]+["')\]]*\s*|[^.!?\n]+$/g) ?? [p];
      for (const rawSentence of sents) {
        const sentence = rawSentence.trim();
        if (!sentence) continue;
        // A single sentence can itself exceed maxTokens (or have no spaces).
        pieces.push(...splitOversizedText(sentence, bodyLimit, count));
      }
    }
    for (const p of pieces) {
      const pt = count(p);
      if (cur && curTok + pt > maxTok) flush();
      cur += (cur ? '\n' : '') + p;
      curTok += pt;
      if (curTok >= target) flush();
    }
    flush();
  }
  return out;
}

export { containsKey };
