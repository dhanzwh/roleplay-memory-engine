/**
 * lang.ts — multilingual text analysis for the lorebook search engine.
 *
 * Focus: Indonesian + English, with Indonesian chat slang, mixed-language
 * (code-switched) sentences, and graceful fallback for any other language.
 *
 * Design rule: stems/slang forms are ADDED as extra index terms next to the
 * exact surface word, never substituted for it. A wrong stemming guess can
 * therefore only add noise, never lose an exact match.
 */

// ----------------------------------------------------------------------------
// Regex helpers (feature-detected so older JS engines don't crash)
// ----------------------------------------------------------------------------

function mkRe(src: string, flags: string, fallback: RegExp): RegExp {
  try {
    return new RegExp(src, flags);
  } catch {
    return fallback;
  }
}

export const WORD_RE = mkRe(
  '[\\p{L}\\p{N}\\p{M}]+',
  'gu',
  /[A-Za-z0-9\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+/g,
);
const ELONG_RE = mkRe('(\\p{L})\\1{2,}', 'gu', /([A-Za-z\u00C0-\u024F\u0400-\u04FF])\1{2,}/g);
export const WORDCH_RE = mkRe('[\\p{L}\\p{N}]', 'u', /[A-Za-z0-9\u00C0-\uFFFF]/);
/** Scripts written without spaces (or agglutinative Hangul): tokenised specially. */
export const UNSPACED_RE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/;
const HANGUL_RE = /[\uAC00-\uD7AF]/;

const SEGMENTER: { segment(s: string): Iterable<{ segment: string; isWordLike?: boolean }> } | null = (() => {
  try {
    const I = (globalThis as any).Intl;
    if (I && typeof I.Segmenter === 'function') return new I.Segmenter(undefined, { granularity: 'word' });
  } catch {
    /* ignore */
  }
  return null;
})();

/** Lowercase, strip Latin/Greek/Cyrillic accents, squash "sooooo" -> "soo". */
export function fold(s: string): string {
  const t = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC').toLowerCase();
  return t.replace(ELONG_RE, '$1$1');
}

/** "Lyra's" -> "Lyra", "don't" -> "dont". */
function cleanApostrophes(s: string): string {
  return s.replace(/['\u2019\u2018]s\b/gi, '').replace(/['\u2019\u2018`\u00B4]/g, '');
}

function bigrams(run: string): string[] {
  const chars = Array.from(run);
  if (chars.length <= 1) return [run];
  const out: string[] = [];
  for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
  return out;
}

function splitUnspaced(run: string): string[] {
  if (HANGUL_RE.test(run)) return bigrams(run);
  if (SEGMENTER) {
    const out: string[] = [];
    for (const s of SEGMENTER.segment(run)) if (s.isWordLike) out.push(s.segment);
    if (out.length) return out;
  }
  return bigrams(run);
}

const SKIP_BEFORE = new Set([
  ' ', '\t', '\r', '*', '_', '"', '\u201C', '\u201D', '\u2018', '\u2019', "'", '(', '[', '{', '<', '>', '-', '\u2014', '\u2013', '~', '`', '\u00AB', '\u00BB', '#',
]);
const BOUNDARY = new Set(['\n', '.', '!', '?', '\u2026', '\u3002', '\uFF01', '\uFF1F']);

function atSentenceStart(text: string, idx: number): boolean {
  for (let i = idx - 1; i >= 0; i--) {
    const ch = text[i];
    if (BOUNDARY.has(ch)) return true;
    if (SKIP_BEFORE.has(ch)) continue;
    return false;
  }
  return true;
}

// ----------------------------------------------------------------------------
// Function words (language detection + dropping from queries)
// ----------------------------------------------------------------------------

const w = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

export const EN_FUNC = w(
  'the and of to in is was were he she they his her with for that this on at by from as it had but not you we are be have did do what who when where how said then there their them would could will can just so if or an my your our its me him us about into out up down over after before been being am no yes',
);

export const ID_FUNC = w(
  'yang dan di ke dari untuk dengan ini itu tidak ada pada adalah saya aku kamu dia mereka kita kami akan sudah belum juga atau tapi tetapi karena jika bisa harus mau lagi sangat banget gue gua gw lo lu loe gak nggak ngga ga enggak udah udh aja saja dong sih kok deh nih tuh sama buat kalo kalau emang memang yg dgn dr utk krn tp jd bs blm sy klo hrs apa siapa kapan dimana mana bagaimana gimana kenapa mengapa lah kah pun nya ya yah lho loh kan sebuah suatu para oleh bagi sebagai dalam antara setelah sebelum saat ketika masih hanya sedang lebih sekali pernah mungkin cuma kayak seperti kok nih tuh',
);

/** Words that are capitalised only because they open a sentence; never treated as names. */
export const OPENERS = w(
  'then suddenly after later meanwhile however finally once now here today tonight tomorrow yesterday soon still maybe perhaps everyone nobody someone something nothing everything kemudian lalu setelah akhirnya tiba sementara namun sekarang nanti besok kemarin semua seseorang mungkin sebelum selama ketika saat dulu dahulu pagi siang sore malam hari minggu bulan tahun bahkan padahal sebab jadi maka sambil tapi but and when while because since although though if as',
);

export function isFunctionWord(t: string): boolean {
  return EN_FUNC.has(t) || ID_FUNC.has(t);
}

// ----------------------------------------------------------------------------
// Indonesian slang <-> canonical form
// ----------------------------------------------------------------------------

const SLANG_PAIRS: [string, string][] = [
  ['gue', 'saya'], ['gua', 'saya'], ['gw', 'saya'], ['sy', 'saya'], ['aku', 'saya'],
  ['lo', 'kamu'], ['lu', 'kamu'], ['loe', 'kamu'], ['elu', 'kamu'], ['kau', 'kamu'],
  ['ngga', 'tidak'], ['nggak', 'tidak'], ['gak', 'tidak'], ['ga', 'tidak'], ['enggak', 'tidak'], ['engga', 'tidak'], ['gk', 'tidak'], ['tdk', 'tidak'], ['ndak', 'tidak'], ['nggk', 'tidak'],
  ['udah', 'sudah'], ['udh', 'sudah'], ['dah', 'sudah'], ['sdh', 'sudah'],
  ['blm', 'belum'], ['bgt', 'sangat'], ['banget', 'sangat'], ['bngt', 'sangat'],
  ['aja', 'saja'], ['aj', 'saja'], ['doang', 'saja'],
  ['emang', 'memang'], ['emg', 'memang'], ['kayak', 'seperti'], ['kyk', 'seperti'], ['spt', 'seperti'],
  ['gimana', 'bagaimana'], ['gmn', 'bagaimana'], ['knp', 'mengapa'],
  ['yg', 'yang'], ['dgn', 'dengan'], ['dr', 'dari'], ['utk', 'untuk'], ['krn', 'karena'], ['karna', 'karena'],
  ['tp', 'tapi'], ['jd', 'jadi'], ['bs', 'bisa'], ['lg', 'lagi'], ['klo', 'kalau'], ['kalo', 'kalau'],
  ['hrs', 'harus'], ['org', 'orang'], ['skrg', 'sekarang'], ['sblm', 'sebelum'], ['stlh', 'setelah'],
  ['dlm', 'dalam'], ['pd', 'pada'], ['mgkn', 'mungkin'], ['bkn', 'bukan'],
  ['males', 'malas'], ['bokap', 'ayah'], ['nyokap', 'ibu'], ['cewek', 'perempuan'], ['cowok', 'laki'],
  ['duit', 'uang'], ['gede', 'besar'], ['bareng', 'bersama'], ['hutang', 'utang'], ['capek', 'lelah'],
  ['bokek', 'miskin'], ['ngomong', 'bicara'], ['bilang', 'berkata'], ['liat', 'lihat'], ['denger', 'dengar'],
  ['pengen', 'ingin'], ['mikir', 'pikir'], ['nyari', 'cari'], ['ngerti', 'mengerti'], ['kasih', 'beri'],
];
const SLANG_TO_CANON = new Map<string, string>();
const CANON_TO_SLANG = new Map<string, string[]>();
for (const [s, c] of SLANG_PAIRS) {
  SLANG_TO_CANON.set(s, c);
  const l = CANON_TO_SLANG.get(c);
  if (l) l.push(s);
  else CANON_TO_SLANG.set(c, [s]);
}

// ----------------------------------------------------------------------------
// Indonesian affix stripping (rule-based, no dictionary)
// ----------------------------------------------------------------------------

const VOWEL = /[aeiou]/;
const ID_PARTICLES = ['lah', 'kah', 'tah', 'pun'];
const ID_POSS = ['nya', 'ku', 'mu'];
const ID_DERIV: [string, number][] = [['kan', 4], ['an', 5], ['i', 5]];

/** [prefix, restoration letters for dropped initial consonants, min remaining length] */
const ID_PREFIX: [string, string[], number][] = [
  ['memper', [''], 4], ['diper', [''], 4],
  ['meny', ['s'], 3], ['meng', ['', 'k'], 3], ['mem', ['', 'p'], 3], ['men', ['', 't'], 3],
  ['peny', ['s'], 3], ['peng', ['', 'k'], 3], ['pem', ['', 'p'], 3], ['pen', ['', 't'], 3],
  ['per', [''], 4], ['ber', [''], 4], ['ter', [''], 4],
  ['me', [''], 4], ['pe', [''], 5], ['be', [''], 5], ['di', [''], 4], ['ke', [''], 5], ['se', [''], 5],
];

const STRONG_ID_AFFIX = /^(meng|meny|memper|peng|peny|diper|diber)|(kan|nya|lah)$/;

export function hasStrongIdAffix(t: string): boolean {
  return t.length >= 6 && STRONG_ID_AFFIX.test(t);
}

export function idStems(word: string): string[] {
  if (word.length < 5 || /\d/.test(word)) return [];
  const out = new Set<string>();
  const add = (s: string) => {
    if (s.length >= 4 && s !== word) out.add(s);
  };

  // 1. suffixes, keeping each intermediate form
  let base = word;
  for (const p of ID_PARTICLES) {
    if (base.endsWith(p) && base.length - p.length >= 4) {
      base = base.slice(0, -p.length);
      add(base);
      break;
    }
  }
  for (const p of ID_POSS) {
    if (base.endsWith(p) && base.length - p.length >= 4) {
      base = base.slice(0, -p.length);
      add(base);
      break;
    }
  }
  for (const [suf, min] of ID_DERIV) {
    if (base.endsWith(suf) && base.length - suf.length >= min) {
      base = base.slice(0, -suf.length);
      add(base);
      break;
    }
  }

  // 2. prefixes on the most stripped form
  for (const [pre, restore, minRest] of ID_PREFIX) {
    if (!base.startsWith(pre)) continue;
    const rest = base.slice(pre.length);
    if (rest.length < minRest) continue;
    for (const c of restore) {
      if (c && !VOWEL.test(rest[0])) continue;
      add(c + rest);
    }
    // nasal prefixes: also try plain me-/pe- (menikah -> nikah, pemain -> main)
    if (pre.length > 2 && (pre[0] === 'm' || pre[0] === 'p') && pre !== 'memper' && pre !== 'per') {
      const alt = base.slice(2);
      if (alt.length >= 4) add(alt);
    }
    break;
  }
  return Array.from(out).slice(0, 6);
}

// ----------------------------------------------------------------------------
// English light stemmer (variants, not a replacement)
// ----------------------------------------------------------------------------

export function enStems(word: string): string[] {
  if (word.length < 4 || /\d/.test(word)) return [];
  const out = new Set<string>();
  const add = (s: string) => {
    if (s.length >= 3 && s !== word) out.add(s);
  };
  const undouble = (b: string) => {
    if (/([b-df-hj-km-prt-vx-z])\1$/.test(b)) add(b.slice(0, -1));
  };
  if (/ies$/.test(word) && word.length > 4) {
    add(word.slice(0, -3) + 'y');
  } else if (/(ied)$/.test(word) && word.length > 4) {
    add(word.slice(0, -3) + 'y');
  } else if (/sses$/.test(word)) {
    add(word.slice(0, -2));
  } else if (/(ing|ed)$/.test(word)) {
    const b = word.replace(/(ing|ed)$/, '');
    if (/[aeiouy]/.test(b) && b.length >= 3) {
      add(b);
      undouble(b);
      if (b.length <= 5 && /[^aeiou][aeiou][^aeiouwxy]$/.test(b)) add(b + 'e');
    }
  } else if (/ly$/.test(word) && word.length > 5) {
    add(word.slice(0, -2));
  } else if (/(ch|sh|x|z)es$/.test(word)) {
    add(word.slice(0, -2));
  } else if (/s$/.test(word) && !/(ss|us|is)$/.test(word)) {
    add(word.slice(0, -1));
  }
  if (/(ness|ment)$/.test(word) && word.length >= 7) add(word.slice(0, -4));
  return Array.from(out).slice(0, 3);
}

// ----------------------------------------------------------------------------
// Analysis
// ----------------------------------------------------------------------------

export interface Tok {
  /** Folded surface form (always indexed). */
  s: string;
  /** Extra index terms: stems and canonical slang forms. */
  v: string[];
  /** Capitalised in the middle of a sentence (likely a name). */
  cap: boolean;
  /** Starts with an uppercase letter anywhere (including sentence start). */
  up: boolean;
}

export interface AnalyzeOptions {
  /** Produce stems / slang variants (default true). */
  variants?: boolean;
  stemming?: boolean;
  slang?: boolean;
}

type Lang = 'id' | 'en' | null;

export function analyze(text: string, o: AnalyzeOptions = {}): Tok[] {
  const clean = cleanApostrophes(text);
  const raws: { s: string; cap: boolean; up: boolean; sent: number }[] = [];
  let sent = 0;
  let prevEnd = 0;
  for (const m of clean.matchAll(WORD_RE)) {
    const idx = m.index ?? 0;
    for (let i = prevEnd; i < idx; i++) {
      if (BOUNDARY.has(clean[i])) {
        sent++;
        break;
      }
    }
    prevEnd = idx + m[0].length;
    const word = m[0];
    const c = word[0];
    const f = fold(word);
    if (UNSPACED_RE.test(f)) {
      for (const t of splitUnspaced(f)) raws.push({ s: t, cap: false, up: false, sent });
    } else if (f.length >= 2) {
      const up = word.length >= 2 && c !== c.toLowerCase();
      const cap = up && !atSentenceStart(clean, idx);
      raws.push({ s: f, cap, up, sent });
    }
  }

  const withVar = o.variants !== false;
  if (!withVar) return raws.map((r) => ({ s: r.s, v: [], cap: r.cap, up: r.up }));
  const stemming = o.stemming !== false;
  const slang = o.slang !== false;

  // language per sentence, with chunk-level fallback
  const hits = new Map<number, [number, number]>();
  let totId = 0;
  let totEn = 0;
  for (const r of raws) {
    const isId = ID_FUNC.has(r.s);
    const isEn = EN_FUNC.has(r.s);
    if (!isId && !isEn) continue;
    let h = hits.get(r.sent);
    if (!h) hits.set(r.sent, (h = [0, 0]));
    if (isId) {
      h[0]++;
      totId++;
    }
    if (isEn) {
      h[1]++;
      totEn++;
    }
  }
  const docLang: Lang = totId > totEn ? 'id' : totEn > totId ? 'en' : null;
  const langOf = (si: number): Lang => {
    const h = hits.get(si);
    if (h && h[0] !== h[1]) return h[0] > h[1] ? 'id' : 'en';
    return docLang;
  };

  const toks: Tok[] = [];
  for (const r of raws) {
    const v: string[] = [];
    if (!r.cap) {
      if (slang) {
        const canon = SLANG_TO_CANON.get(r.s);
        if (canon) v.push(canon);
      }
      if (stemming && !UNSPACED_RE.test(r.s) && !isFunctionWord(r.s)) {
        const lang = langOf(r.sent);
        if (lang === 'id') {
          v.push(...idStems(r.s));
          // Indonesian sentences often contain English action words and adjectives.
          // Keep English morphology as a secondary additive path for those tokens.
          v.push(...enStems(r.s));
        } else if (lang === 'en') {
          v.push(...enStems(r.s));
          if (hasStrongIdAffix(r.s)) v.push(...idStems(r.s));
        } else {
          if (hasStrongIdAffix(r.s)) v.push(...idStems(r.s));
          v.push(...enStems(r.s));
        }
      }
    }
    toks.push({ s: r.s, v: v.length > 1 ? Array.from(new Set(v)) : v, cap: r.cap, up: r.up });
  }
  return toks;
}

/** Surface tokens only. */
export function tokenize(text: string): string[] {
  return analyze(text, { variants: false }).map((t) => t.s);
}

/**
 * Forms a QUERY word may take in documents. All languages are tried because the
 * query's language is unknown; forms that do not exist in the index cost nothing.
 */
export function queryForms(surface: string, o: { stemming?: boolean; slang?: boolean } = {}): { stems: string[]; slang: string[] } {
  const stems: string[] = [];
  const sl: string[] = [];
  if (o.slang !== false) {
    const canon = SLANG_TO_CANON.get(surface);
    if (canon) sl.push(canon);
    const rev = CANON_TO_SLANG.get(surface);
    if (rev) sl.push(...rev);
  }
  if (o.stemming !== false && !UNSPACED_RE.test(surface)) {
    stems.push(...idStems(surface), ...enStems(surface));
  }
  return { stems: Array.from(new Set(stems)), slang: sl };
}

export { containsKeyIn as containsKey };

function containsKeyIn(hay: string, key: string): boolean {
  if (UNSPACED_RE.test(key)) return hay.includes(key);
  let from = 0;
  for (;;) {
    const i = hay.indexOf(key, from);
    if (i < 0) return false;
    // Left boundary only, so "lyra" also matches "lyras" / "lyranya".
    if (i === 0 || !WORDCH_RE.test(hay[i - 1])) return true;
    from = i + 1;
  }
}

// ----------------------------------------------------------------------------
// Seed bilingual synonym groups (Indonesian <-> English roleplay vocabulary).
// Extend with engine.addSynonyms([...]) for your own world.
// ----------------------------------------------------------------------------

export const SEED_SYNONYMS: string[][] = [
  ['pedang', 'sword', 'blade'],
  ['khianat', 'pengkhianat', 'betray', 'betrayal', 'betrayed', 'traitor', 'treachery'],
  ['serang', 'attack', 'assault', 'ambush', 'raid'],
  ['dendam', 'revenge', 'vengeance', 'avenge'],
  ['utang', 'hutang', 'debt', 'owe'],
  ['emas', 'gold'],
  ['perak', 'silver'],
  ['darah', 'blood'],
  ['racun', 'poison', 'venom'],
  ['obat', 'medicine', 'potion', 'herb', 'remedy', 'cure'],
  ['penyihir', 'sihir', 'mage', 'wizard', 'witch', 'magic', 'sorcerer', 'spell'],
  ['naga', 'dragon'],
  ['hutan', 'forest', 'woods'],
  ['kerajaan', 'kingdom', 'realm'],
  ['raja', 'king'],
  ['ratu', 'queen'],
  ['putri', 'princess'],
  ['pangeran', 'prince'],
  ['pahlawan', 'hero'],
  ['musuh', 'enemy', 'foe'],
  ['perang', 'war'],
  ['pertempuran', 'battle', 'fight', 'combat'],
  ['kuil', 'temple', 'shrine'],
  ['desa', 'kampung', 'village'],
  ['pulang', 'balik', 'kembali', 'return', 'home'],
  ['bilang', 'kata', 'berkata', 'ucap', 'say', 'said', 'tell', 'told'],
  ['pergi', 'berangkat', 'go', 'leave', 'left', 'depart'],
  ['takluk', 'menyerah', 'surrender', 'yield'],
  ['kota', 'city', 'town'],
  ['kastil', 'istana', 'castle', 'palace', 'fortress'],
  ['penjara', 'prison', 'dungeon', 'jail'],
  ['teman', 'sahabat', 'friend', 'ally', 'companion'],
  ['saudara', 'sibling', 'brother', 'sister'],
  ['ayah', 'bapak', 'father'],
  ['ibu', 'mother'],
  ['anak', 'child', 'kid'],
  ['mati', 'tewas', 'meninggal', 'dead', 'death', 'die', 'died'],
  ['bunuh', 'kill', 'murder', 'slay'],
  ['cinta', 'love'],
  ['benci', 'hate'],
  ['marah', 'angry', 'anger', 'furious'],
  ['takut', 'afraid', 'fear', 'scared'],
  ['rahasia', 'secret'],
  ['sumpah', 'oath', 'vow', 'swear'],
  ['malam', 'night'],
  ['api', 'fire', 'flame'],
  ['jembatan', 'bridge'],
  ['sungai', 'river'],
  ['gunung', 'mountain'],
  ['laut', 'sea', 'ocean'],
  ['kapal', 'ship', 'boat'],
  ['kuda', 'horse'],
  ['pedagang', 'merchant', 'trader'],
  ['pembunuh', 'assassin', 'killer', 'murderer'],
  ['penjaga', 'guard', 'sentry'],
  ['prajurit', 'tentara', 'soldier', 'warrior'],
  ['ksatria', 'knight'],
  ['pencuri', 'maling', 'thief', 'rogue', 'burglar'],
  ['jebakan', 'trap'],
  ['sandera', 'hostage'],
  ['kutukan', 'curse'],
  ['kunci', 'key', 'lock'],
  ['peta', 'map'],
  ['harta', 'treasure', 'loot'],
  ['tersesat', 'lost'],
  ['menang', 'win', 'victory', 'won'],
  ['kalah', 'lose', 'defeat'],
  ['kabur', 'lari', 'flee', 'escape'],
  ['curiga', 'suspect', 'suspicious', 'suspicion'],
  ['bohong', 'dusta', 'lie', 'liar', 'lying'],
  ['janji', 'promise'],
  ['tolong', 'help', 'rescue'],
  ['luka', 'wound', 'injury', 'injured'],
];
