/**
 * lorebookSearch.ts  (v3 — Indonesian + English, time/place aware, 5 MB+ ready)
 * ---------------------------------------------------------------------------
 * Dependency-free, local, context-aware search + feature reranker for roleplay
 * lorebooks. Replaces plain BM25 and fuses with your embedding results.
 *
 * Needs the sibling files ./lang.ts and ./scene.ts.
 *
 * Beyond plain BM25 it adds:
 *  - Indonesian + English analysis: affix stemming (meny-, meng-, ber-, -kan,
 *    -nya ...), English stems, Indonesian slang <-> standard forms (gue/saya,
 *    nggak/tidak, udah/sudah ...). Variants are ADDED beside the exact word.
 *  - Code-switching: language is detected per sentence, so a mixed
 *    Indonesian/English chunk is handled sentence by sentence.
 *  - Bilingual synonym groups (pedang <-> sword, khianat <-> betray ...) so an
 *    Indonesian query finds English lore and vice versa. Extend them yourself.
 *  - Fuzzy matching for typos / spelling variants / minor-language words
 *    (trigram index over the vocabulary only, so memory stays small).
 *  - Context-aware queries with decaying weights + a session memory of "active"
 *    names, so "dia ngapain?" still resolves to the character in the scene.
 *  - Entity detection (auto or manual), lorebook keys, pseudo-relevance
 *    feedback, auto stop-words, proximity + phrase features, recency,
 *    continuity, MMR de-duplication.
 *  - Vector fusion (weighted features), incremental add/update/remove,
 *    save/load, an evaluation helper and a weight auto-tuner.
 *  - TIME + PLACE awareness: reads scene headers ("Minggu, 26 Desember 2024 |
 *    JW Marriott Medan, Grand Hall") from chunks and recent messages, tracks the
 *    current scene, understands "kemarin / 3 hari lalu / 20 Desember", boosts
 *    same-place and time-relevant memories, and demotes events dated AFTER the
 *    current scene (rewinds / branches).
 *  - LARGE LOREBOOKS: typed-array postings (compact()), non-blocking build
 *    (addManyAsync), binary snapshot/restore, two-stage reranking.
 */

import {
  analyze,
  tokenize,
  fold,
  queryForms,
  isFunctionWord,
  containsKey,
  OPENERS,
  SEED_SYNONYMS,
  UNSPACED_RE,
} from './lang';
import type { Tok } from './lang';
import { parseStamps, stripDates, trackScene, parseTimeRefs, placeSim } from './scene';
import type { Stamp, PlaceKey } from './scene';

export { tokenize, fold, analyze } from './lang';
export type { Stamp } from './scene';

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export interface ChunkKnowledgeMetadata {
  /** Stable event identity; required to use the explicit knowledge ledger. */
  eventId?: string;
  /** Explicitly public facts may be used by every character. Never inferred. */
  visibility?: 'private' | 'public' | 'narrator-only';
  /** Canonical character IDs explicitly granted this memory. */
  knownBy?: string[];
  /** Canonical character IDs who directly witnessed the event/memory. */
  witnessedBy?: string[];
  /** Canonical character IDs explicitly told about it. */
  toldTo?: string[];
  /** Optional fine-grained fact IDs; when present all must be known. */
  factIds?: string[];
}

export interface Chunk {
  id: string;
  text: string;
  /** Optional short title. Its words get extra weight. */
  title?: string;
  /** Lorebook trigger phrases. If one appears in the recent chat, the chunk is boosted. */
  keys?: string[];
  /** Story order (higher = newer). Defaults to insertion order. */
  order?: number;
  /** Free-form type such as "pinned", "summary", "entry". Used by kindBoost. */
  kind?: string;
  /** Id of the chat message this chunk summarises (lets the planner skip it when that message is in context). */
  source?: string;
  /** Optional explicit scene header, e.g. "Minggu, 26 Desember 2024 | JW Marriott Medan". Otherwise read from the text. */
  header?: string;
  /** Explicit knowledge metadata. Absence means unknown to NPCs in strict mode. */
  knowledge?: ChunkKnowledgeMetadata;
}

export interface ContextMessage {
  text: string;
  role?: 'user' | 'assistant' | string;
}

export interface Weights {
  lex: number;
  vec: number;
  ent: number;
  key: number;
  phrase: number;
  prox: number;
  rec: number;
  cont: number;
  /** Same place as the current scene / a place the user mentioned. */
  place: number;
  /** Close in time to a time the user referred to ("kemarin", "20 Desember"). */
  tprox: number;
  /** Closer in story time to the current scene. */
  age: number;
  /** Penalty for chunks dated AFTER the current scene. */
  future: number;
  /** Extra score per chunk kind, e.g. { pinned: 0.3 }. */
  kindBoost: Record<string, number>;
}

export interface Config {
  k1: number;
  b: number;
  delta: number;
  titleBoost: number;
  autoStopRatio: number;

  // language layer
  stemming: boolean;
  slang: boolean;
  synonyms: boolean;
  seedSynonyms: boolean;
  /** Weight of stem / slang variants relative to the exact word. */
  stemWeight: number;
  /** Weight of synonym-group members relative to the exact word. */
  synonymWeight: number;

  // context
  contextTurns: number;
  contextDecay: number;
  assistantFactor: number;
  maxQueryTerms: number;
  sessionMemory: boolean;
  sessionDecay: number;
  sessionWeight: number;

  // entities
  autoEntities: boolean;
  entityMinDocs: number;
  entityMinRatio: number;
  entityBoost: number;

  // fuzzy
  fuzzy: boolean;
  fuzzyMinSim: number;
  fuzzyWeight: number;
  fuzzyMaxPerTerm: number;

  // pseudo relevance feedback
  prfDocs: number;
  prfTerms: number;
  prfWeight: number;

  /** 1 = pure relevance, lower = more diversity. */
  mmrLambda: number;
  /** MMR de-duplication is applied to this many top results; the rest follow by score. */
  mmrTop: number;
  /** Only this many top candidates get the expensive phrase/proximity features. */
  deepRerank: number;

  // time / place
  /** Remove the date part of scene headers from the keyword index. */
  stripDates: boolean;
  /** Year to assume for headers like "26 Desember" that have none. */
  defaultYear?: number | null;
  /** Story-time scale (days) of the recency feature. */
  ageScaleDays: number;
  /** Weight of older-scene context after the scene changed. */
  oldSceneFactor: number;
  /** How strongly the current scene's place counts as a target. */
  scenePlaceWeight: number;
  /** Extra candidates pulled in by time / place references. */
  timePull: number;
  placePull: number;

  weights: Weights;
}

export interface LexicalExpansionTrace {
  /** Exact folded token seen in the current query/context term set. */
  surface: string;
  /** Indexed alternatives that were actually eligible for lexical expansion. */
  variants: {
    term: string;
    source: 'surface' | 'stem' | 'slang' | 'synonym' | 'synonym-stem' | 'fuzzy';
    weight: number;
  }[];
}

export interface SearchInfo {
  scene: Stamp | null;
  nowT: number | null;
  timeRefs: { t: number; sigma: number; kind: string }[];
  places: { venue: string; weight: number; mentioned: boolean }[];
  /** Auditable query-side lexical expansion; contains query/context terms only. */
  lexicalExpansions: LexicalExpansionTrace[];
  sceneBoundary: number;
  candidates: number;
  ms: number;
}

export interface SearchOptions {
  /** Earlier messages, oldest -> newest. Do not include the latest message (that is `query`). */
  context?: ContextMessage[];
  /** Optional vector results from your embedding model, sorted best-first: [{ id, score }]. */
  vector?: { id: string; score: number }[];
  /** How many ranked chunks to return. Default 60. */
  limit?: number;
  /** Candidate pool size per retriever. Default 150. */
  pool?: number;
  /** Chunk ids that were injected into the previous turn(s). */
  recentlyUsedIds?: Iterable<string>;
  /** Chunk ids to never return (e.g. already visible in recent chat). */
  excludeIds?: Iterable<string>;
  weights?: Partial<Weights>;
  mmrLambda?: number;
  /** Use and update the session memory of active names. Default: config.sessionMemory. */
  session?: boolean;
  /** Current scene. Omit to detect it from the newest header in `context`; null = no scene. */
  scene?: Stamp | null;
  /** Story "now" in days since 1970 (default: the scene's time). */
  now?: number | null;
  /** Optional per-query candidate gate. Applied before PRF and final ranking. */
  candidateFilter?: (chunk: Chunk) => boolean;
  /** Receives what the search understood about time, place and scene. */
  debug?: (info: SearchInfo) => void;
}

export interface Features {
  lex: number;
  vec: number;
  ent: number;
  key: number;
  phrase: number;
  prox: number;
  rec: number;
  cont: number;
  place: number;
  tprox: number;
  age: number;
  future: number;
  kind: number;
}

export interface SearchHit {
  id: string;
  score: number;
  features: Features;
  /** Optional rank-fusion provenance when returned by the hybrid retriever. */
  fusion?: { rrfScore: number; sources: string[]; ranks: Record<string, number> };
}

// ----------------------------------------------------------------------------
// Defaults
// ----------------------------------------------------------------------------

export const DEFAULT_WEIGHTS: Weights = {
  lex: 1.0,
  vec: 1.0,
  ent: 0.35,
  key: 0.5,
  phrase: 0.15,
  prox: 0.15,
  rec: 0.05,
  cont: 0.03,
  place: 0.35,
  tprox: 0.6,
  age: 0.1,
  future: 0.8,
  kindBoost: {},
};

export const DEFAULT_CONFIG: Config = {
  k1: 1.2,
  b: 0.75,
  delta: 1.0,
  titleBoost: 2,
  autoStopRatio: 0.3,

  stemming: true,
  slang: true,
  synonyms: true,
  seedSynonyms: true,
  stemWeight: 0.55,
  synonymWeight: 0.5,

  contextTurns: 4,
  contextDecay: 0.6,
  assistantFactor: 0.8,
  maxQueryTerms: 64,
  sessionMemory: true,
  sessionDecay: 0.75,
  sessionWeight: 0.5,

  autoEntities: true,
  entityMinDocs: 2,
  entityMinRatio: 0.5,
  entityBoost: 1.0,

  fuzzy: true,
  fuzzyMinSim: 0.75,
  fuzzyWeight: 0.45,
  fuzzyMaxPerTerm: 3,

  prfDocs: 5,
  prfTerms: 8,
  prfWeight: 0.25,

  mmrLambda: 0.85,
  mmrTop: 200,
  deepRerank: 200,

  stripDates: true,
  defaultYear: null,
  ageScaleDays: 14,
  oldSceneFactor: 0.35,
  scenePlaceWeight: 0.7,
  timePull: 40,
  placePull: 60,

  weights: DEFAULT_WEIGHTS,
};

// ----------------------------------------------------------------------------
// Small helpers
// ----------------------------------------------------------------------------

function trigrams(term: string): string[] {
  const p = '^' + term + '(a: Int32Array, b: Int32Array): number {
  let i = 0;
  let j = 0;
  let inter = 0;
  while (i < a.length && j < b.length) {
    const x = a[i];
    const y = b[j];
    if (x === y) {
      inter++;
      i++;
      j++;
    } else if (x < y) i++;
    else j++;
  }
  const uni = a.length + b.length - inter;
  return uni ? inter / uni : 0;
}

/** Proximity of matched query groups inside a document (1 = all adjacent). */
function proximity(forms: string[][], termToGroup: Map<string, number>, nGroups: number): number {
  if (nGroups < 2) return 0;
  const evPos: number[] = [];
  const evGrp: number[] = [];
  const matched = new Set<number>();
  for (let p = 0; p < forms.length; p++) {
    let seen: Set<number> | null = null;
    for (const f of forms[p]) {
      const g = termToGroup.get(f);
      if (g === undefined) continue;
      if (!seen) seen = new Set();
      if (seen.has(g)) continue;
      seen.add(g);
      evPos.push(p);
      evGrp.push(g);
      matched.add(g);
    }
  }
  const M = matched.size;
  if (M < 2) return 0;
  const cnt = new Map<number, number>();
  let have = 0;
  let best = Infinity;
  let l = 0;
  for (let r = 0; r < evPos.length; r++) {
    const g = evGrp[r];
    const c = (cnt.get(g) ?? 0) + 1;
    cnt.set(g, c);
    if (c === 1) have++;
    while (have === M) {
      best = Math.min(best, evPos[r] - evPos[l] + 1);
      const gl = evGrp[l];
      const cl = (cnt.get(gl) ?? 1) - 1;
      cnt.set(gl, cl);
      if (cl === 0) have--;
      l++;
    }
  }
  return (M / nGroups) * (1 / (1 + Math.max(0, best - M) / 8));
}

/** Removes whole scene headers (date + place) so they don't act as query words. */
function stripHeaders(text: string): string {
  const st = parseStamps(text, { max: 8 });
  if (!st.length) return text;
  let out = '';
  let pos = 0;
  for (const s of st) {
    if (s.start < pos) continue;
    out += text.slice(pos, s.start) + ' ';
    pos = s.end;
  }
  return out + text.slice(pos);
}

// ----------------------------------------------------------------------------
// Engine
// ----------------------------------------------------------------------------

interface Doc {
  chunk: Chunk;
  len: number;
  /** Sorted term ids and their weights. */
  termIds: Int32Array;
  tfs: Float32Array;
  capTerms: string[];
  upTerms: string[];
  keys: string[];
  order: number;
  stamps: Stamp[];
  /** Text actually indexed (scene dates removed). */
  itext: string;
}

interface Analysis {
  surf: string[];
  forms: string[][];
}

type IntList = number[] | Int32Array;
type FloatList = number[] | Float32Array;

const MAX_TRIGRAM_LIST = 3000;
const ANALYSIS_CACHE = 400;

export interface Snapshot {
  meta: string;
  bin: ArrayBuffer;
}

export class LorebookSearch {
  readonly cfg: Config;

  private termId = new Map<string, number>();
  private termStr: string[] = [];
  private postDocs: IntList[] = [];
  private postTfs: FloatList[] = [];
  private docs: (Doc | undefined)[] = [];
  private idToIdx = new Map<string, number>();
  private liveCount = 0;
  private totalLen = 0;
  private seq = 0;
  private minOrder = Infinity;
  private maxOrder = -Infinity;

  private tri = new Map<string, number[]>();
  private capDocs = new Map<string, number>();
  private upDocs = new Map<string, number>();
  private manual = new Set<string>();
  private manualRaw: string[] = [];
  private keyMap = new Map<string, Set<number>>();

  private synGroups: string[][] = [];
  private synMap = new Map<string, number[]>();
  private userSyn: string[][] = [];

  private session = new Map<string, number>();
  private acache = new Map<number, Analysis>();

  // time / place registries
  private venueDocs = new Map<string, Set<number>>();
  private venueKey = new Map<string, PlaceKey>();
  private venueTok = new Map<string, Set<string>>();
  private subCount = new Map<string, number>();
  private datedDirty = true;
  private dT = new Float64Array(0);
  private dIdx = new Int32Array(0);

  constructor(config: Partial<Config> = {}) {
    this.cfg = {
      ...DEFAULT_CONFIG,
      ...config,
      weights: { ...DEFAULT_WEIGHTS, ...(config.weights ?? {}) },
    };
    if (this.cfg.seedSynonyms) for (const g of SEED_SYNONYMS) this.registerSynonyms(g);
  }

  get size(): number {
    return this.liveCount;
  }

  has(id: string): boolean {
    return this.idToIdx.has(id);
  }

  getChunk(id: string): Chunk | undefined {
    const i = this.idToIdx.get(id);
    return i === undefined ? undefined : this.docs[i]?.chunk;
  }

  /** Scene headers (time + place) found in a chunk. */
  stampsOf(id: string): Stamp[] {
    const i = this.idToIdx.get(id);
    return i === undefined ? [] : this.docs[i]?.stamps ?? [];
  }

  /** Names that should always count as entities (characters, places, items, aliases). */
  addEntities(names: string[]): void {
    for (const n of names) {
      this.manualRaw.push(n);
      for (const t of tokenize(n)) this.manual.add(t);
    }
  }

  /** Your own synonym groups (any languages), e.g. [["kael","sir kael","the knight"]]. Single words work best. */
  addSynonyms(groups: string[][]): void {
    for (const g of groups) {
      this.userSyn.push(g);
      this.registerSynonyms(g);
    }
  }

  private registerSynonyms(group: string[]): void {
    const members = Array.from(new Set(group.map((m) => fold(m).trim()).filter((m) => m && !/\s/.test(m))));
    if (members.length < 2) return;
    const gid = this.synGroups.length;
    this.synGroups.push(members);
    for (const m of members) {
      const l = this.synMap.get(m);
      if (l) l.push(gid);
      else this.synMap.set(m, [gid]);
    }
  }

  private synonymsOf(forms: string[]): string[] {
    const out = new Set<string>();
    const self = new Set(forms);
    for (const f of forms) {
      const gids = this.synMap.get(f);
      if (!gids) continue;
      for (const g of gids) for (const m of this.synGroups[g]) if (!self.has(m)) out.add(m);
    }
    return Array.from(out);
  }

  /** Forget which names were "active" in recent turns (call when a new chat/scene starts). */
  resetSession(): void {
    this.session.clear();
  }

  addMany(chunks: Chunk[]): void {
    for (const c of chunks) this.add(c);
  }

  /** Same as addMany but yields to the event loop so the UI never freezes. */
  async addManyAsync(
    chunks: Chunk[],
    o: { batch?: number; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<void> {
    const batch = o.batch ?? 250;
    for (let i = 0; i < chunks.length; i += batch) {
      const end = Math.min(chunks.length, i + batch);
      for (let j = i; j < end; j++) this.add(chunks[j]);
      o.onProgress?.(end, chunks.length);
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  /**
   * Freezes posting lists into typed arrays (about half the memory, faster scans).
   * Call once after bulk loading. Later add/remove still works.
   */
  compact(): void {
    for (let t = 0; t < this.postDocs.length; t++) {
      if (Array.isArray(this.postDocs[t])) {
        this.postDocs[t] = Int32Array.from(this.postDocs[t]);
        this.postTfs[t] = Float32Array.from(this.postTfs[t]);
      }
    }
    this.acache.clear();
  }

  private thaw(tid: number): void {
    if (!Array.isArray(this.postDocs[tid])) {
      this.postDocs[tid] = Array.from(this.postDocs[tid]);
      this.postTfs[tid] = Array.from(this.postTfs[tid]);
    }
  }

  // -- stamps / places -------------------------------------------------------

  private computeStamps(chunk: Chunk): { stamps: Stamp[]; itext: string } {
    const o = { defaultYear: this.cfg.defaultYear ?? null };
    const head = chunk.header ? parseStamps(chunk.header, { max: 1, ...o }) : [];
    const body = parseStamps(chunk.text, { max: 4, ...o });
    return {
      stamps: [...head, ...body].slice(0, 5),
      itext: this.cfg.stripDates && body.length ? stripDates(chunk.text, body) : chunk.text,
    };
  }

  private registerStamps(idx: number, stamps: Stamp[]): void {
    const venues = new Set<string>();
    const subs = new Set<string>();
    for (const s of stamps) {
      if (s.venue) venues.add(s.venue);
      if (s.sub) subs.add(s.sub);
    }
    for (const v of venues) {
      let set = this.venueDocs.get(v);
      if (!set) {
        this.venueDocs.set(v, (set = new Set()));
        const s = stamps.find((x) => x.venue === v) as Stamp;
        this.venueKey.set(v, { venue: v, vtoks: s.vtoks, sub: '', ptoks: s.vtoks });
        for (const t of s.vtoks) {
          let ts = this.venueTok.get(t);
          if (!ts) this.venueTok.set(t, (ts = new Set()));
          ts.add(v);
        }
      }
      set.add(idx);
    }
    for (const sb of subs) this.subCount.set(sb, (this.subCount.get(sb) ?? 0) + 1);
    this.datedDirty = true;
  }

  private unregisterStamps(idx: number, stamps: Stamp[]): void {
    const venues = new Set<string>();
    const subs = new Set<string>();
    for (const s of stamps) {
      if (s.venue) venues.add(s.venue);
      if (s.sub) subs.add(s.sub);
    }
    for (const v of venues) {
      const set = this.venueDocs.get(v);
      if (!set) continue;
      set.delete(idx);
      if (!set.size) {
        this.venueDocs.delete(v);
        const k = this.venueKey.get(v);
        this.venueKey.delete(v);
        if (k) {
          for (const t of k.vtoks) {
            const ts = this.venueTok.get(t);
            if (ts) {
              ts.delete(v);
              if (!ts.size) this.venueTok.delete(t);
            }
          }
        }
      }
    }
    for (const sb of subs) {
      const n = (this.subCount.get(sb) ?? 0) - 1;
      if (n > 0) this.subCount.set(sb, n);
      else this.subCount.delete(sb);
    }
    this.datedDirty = true;
  }

  private primaryT(d: Doc): number | null {
    for (const s of d.stamps) if (s.t !== null) return s.t;
    return null;
  }

  private rebuildDated(): void {
    if (!this.datedDirty) return;
    const pairs: [number, number][] = [];
    for (let i = 0; i < this.docs.length; i++) {
      const d = this.docs[i];
      if (!d) continue;
      const t = this.primaryT(d);
      if (t !== null) pairs.push([t, i]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    this.dT = Float64Array.from(pairs, (p) => p[0]);
    this.dIdx = Int32Array.from(pairs, (p) => p[1]);
    this.datedDirty = false;
  }

  /** The k chunks dated closest to time t. */
  private nearestDated(t: number, k: number): number[] {
    this.rebuildDated();
    const n = this.dT.length;
    if (!n) return [];
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.dT[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    let l = lo - 1;
    let r = lo;
    const out: number[] = [];
    while (out.length < k && (l >= 0 || r < n)) {
      const dl = l >= 0 ? t - this.dT[l] : Infinity;
      const dr = r < n ? this.dT[r] - t : Infinity;
      if (dl <= dr) out.push(this.dIdx[l--]);
      else out.push(this.dIdx[r++]);
    }
    return out;
  }

  /** Known venues mentioned in a (folded) text, with confidence 0..1. */
  private findPlaces(folded: string, toks: Set<string>): Map<string, number> {
    const out = new Map<string, number>();
    for (const v of this.venueDocs.keys()) {
      if (v.length >= 4 && containsKey(folded, v)) out.set(v, 1);
    }
    const matched = new Map<string, number>();
    const unique = new Set<string>();
    for (const t of toks) {
      const vs = this.venueTok.get(t);
      if (!vs) continue;
      const w = 1 / vs.size;
      for (const v of vs) {
        matched.set(v, (matched.get(v) ?? 0) + w);
        if (vs.size === 1 && t.length >= 4) unique.add(v);
      }
    }
    for (const [v, m] of matched) {
      if (out.has(v)) continue;
      const k = this.venueKey.get(v);
      if (!k) continue;
      let total = 0;
      for (const t of k.vtoks) total += 1 / (this.venueTok.get(t)?.size ?? 1);
      const conf = Math.max(total ? m / total : 0, unique.has(v) ? 0.7 : 0);
      if (conf >= 0.6) out.set(v, conf);
    }
    return out;
  }

  // -- add / remove ----------------------------------------------------------

  /** Add a chunk. If the id already exists it is replaced (so this is also "update"). */
  add(chunk: Chunk): void {
    if (this.idToIdx.has(chunk.id)) this.remove(chunk.id);
    const idx = this.docs.length;
    const { stamps, itext } = this.computeStamps(chunk);
    const aopt = { stemming: this.cfg.stemming, slang: this.cfg.slang };
    const toks = analyze(itext, aopt);
    const titleToks = chunk.title ? analyze(chunk.title, aopt) : [];

    const counts = new Map<number, number>();
    const bump = (t: string, by: number) => {
      let id = this.termId.get(t);
      if (id === undefined) id = this.newTerm(t);
      counts.set(id, (counts.get(id) ?? 0) + by);
    };
    for (const t of titleToks) {
      bump(t.s, this.cfg.titleBoost);
      for (const v of t.v) bump(v, this.cfg.titleBoost);
    }
    for (const t of toks) {
      bump(t.s, 1);
      for (const v of t.v) bump(v, 1);
    }

    const ids = Array.from(counts.keys()).sort((a, b) => a - b);
    const termIds = Int32Array.from(ids);
    const tfs = Float32Array.from(ids, (id) => counts.get(id) as number);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      this.thaw(id);
      (this.postDocs[id] as number[]).push(idx);
      (this.postTfs[id] as number[]).push(tfs[i]);
    }

    const capSet = new Set<string>();
    const upSet = new Set<string>();
    if (this.cfg.autoEntities) {
      for (const t of toks) {
        if (UNSPACED_RE.test(t.s)) continue;
        if (t.cap) capSet.add(t.s);
        if (t.up) upSet.add(t.s);
      }
    }
    const capTerms = Array.from(capSet);
    const upTerms = Array.from(upSet);
    for (const c of capTerms) this.capDocs.set(c, (this.capDocs.get(c) ?? 0) + 1);
    for (const c of upTerms) this.upDocs.set(c, (this.upDocs.get(c) ?? 0) + 1);

    const keys = (chunk.keys ?? []).map((k) => fold(k).trim()).filter(Boolean);
    for (const k of keys) {
      let s = this.keyMap.get(k);
      if (!s) this.keyMap.set(k, (s = new Set()));
      s.add(idx);
    }

    const order = chunk.order ?? this.seq++;
    this.minOrder = Math.min(this.minOrder, order);
    this.maxOrder = Math.max(this.maxOrder, order);

    const len = toks.length + titleToks.length;
    this.docs.push({ chunk, len, termIds, tfs, capTerms, upTerms, keys, order, stamps, itext: itext === chunk.text ? '' : itext });
    this.idToIdx.set(chunk.id, idx);
    this.registerStamps(idx, stamps);
    this.liveCount++;
    this.totalLen += len;
  }

  remove(id: string): boolean {
    const idx = this.idToIdx.get(id);
    if (idx === undefined) return false;
    const d = this.docs[idx];
    if (!d) return false;
    for (const tid of d.termIds) {
      this.thaw(tid);
      const pd = this.postDocs[tid] as number[];
      const pt = this.postTfs[tid] as number[];
      const p = pd.indexOf(idx);
      if (p >= 0) {
        const last = pd.length - 1;
        pd[p] = pd[last];
        pt[p] = pt[last];
        pd.pop();
        pt.pop();
      }
    }
    for (const c of d.capTerms) {
      const n = (this.capDocs.get(c) ?? 0) - 1;
      if (n > 0) this.capDocs.set(c, n);
      else this.capDocs.delete(c);
    }
    for (const c of d.upTerms) {
      const n = (this.upDocs.get(c) ?? 0) - 1;
      if (n > 0) this.upDocs.set(c, n);
      else this.upDocs.delete(c);
    }
    for (const k of d.keys) {
      const s = this.keyMap.get(k);
      if (s) {
        s.delete(idx);
        if (!s.size) this.keyMap.delete(k);
      }
    }
    this.unregisterStamps(idx, d.stamps);
    this.docs[idx] = undefined;
    this.acache.delete(idx);
    this.idToIdx.delete(id);
    this.liveCount--;
    this.totalLen -= d.len;
    return true;
  }

  // -- persistence -----------------------------------------------------------

  /** Chunks + your custom entities/synonyms as JSON. The index is rebuilt on load. */
  toJSON(): string {
    const chunks: Chunk[] = [];
    for (const d of this.docs) if (d) chunks.push({ ...d.chunk, order: d.order });
    return JSON.stringify({ v: 2, chunks, entities: this.manualRaw, synonyms: this.userSyn });
  }

  static fromJSON(json: string, config: Partial<Config> = {}): LorebookSearch {
    const o = JSON.parse(json) as { chunks: Chunk[]; entities?: string[]; synonyms?: string[][] };
    const e = new LorebookSearch(config);
    if (o.entities?.length) e.addEntities(o.entities);
    if (o.synonyms?.length) e.addSynonyms(o.synonyms);
    e.addMany(o.chunks);
    return e;
  }

  /**
   * Full index snapshot (metadata JSON + binary postings). Loading it skips all
   * text analysis, so a 5 MB lorebook starts in a fraction of the build time.
   * Store `meta` and `bin` as two files / blobs. Rebuild from chunks if the
   * engine version or analysis settings (stemming, slang, stripDates) change.
   */
  snapshot(): Snapshot {
    const remap = new Int32Array(this.docs.length).fill(-1);
    const live: number[] = [];
    for (let i = 0; i < this.docs.length; i++) {
      if (this.docs[i]) {
        remap[i] = live.length;
        live.push(i);
      }
    }
    const nT = this.termStr.length;
    let total = 0;
    for (let t = 0; t < nT; t++) total += this.postDocs[t].length;
    const buf = new ArrayBuffer((nT + 1) * 4 + total * 8);
    const offs = new Int32Array(buf, 0, nT + 1);
    const pd = new Int32Array(buf, (nT + 1) * 4, total);
    const pt = new Float32Array(buf, (nT + 1) * 4 + total * 4, total);
    let p = 0;
    for (let t = 0; t < nT; t++) {
      offs[t] = p;
      const a = this.postDocs[t];
      const b = this.postTfs[t];
      for (let i = 0; i < a.length; i++) {
        pd[p] = remap[a[i]];
        pt[p] = b[i];
        p++;
      }
    }
    offs[nT] = p;
    const meta = JSON.stringify({
      v: 3,
      nT,
      total,
      terms: this.termStr,
      docs: live.map((i) => {
        const d = this.docs[i] as Doc;
        return { c: { ...d.chunk, order: d.order }, len: d.len, cap: d.capTerms, up: d.upTerms };
      }),
      entities: this.manualRaw,
      synonyms: this.userSyn,
      seq: this.seq,
    });
    return { meta, bin: buf };
  }

  static fromSnapshot(snap: Snapshot, config: Partial<Config> = {}): LorebookSearch {
    const o = JSON.parse(snap.meta) as {
      v: number;
      nT: number;
      total: number;
      terms: string[];
      docs: { c: Chunk; len: number; cap: string[]; up: string[] }[];
      entities: string[];
      synonyms: string[][];
      seq: number;
    };
    if (o.v !== 3) throw new Error('Unsupported snapshot version');
    const e = new LorebookSearch(config);
    if (o.entities?.length) e.addEntities(o.entities);
    if (o.synonyms?.length) e.addSynonyms(o.synonyms);
    const { nT, total } = o;
    const offs = new Int32Array(snap.bin, 0, nT + 1);
    const pd = new Int32Array(snap.bin, (nT + 1) * 4, total);
    const pt = new Float32Array(snap.bin, (nT + 1) * 4 + total * 4, total);

    for (let t = 0; t < nT; t++) {
      const term = o.terms[t];
      e.termStr.push(term);
      e.termId.set(term, t);
      e.indexTrigrams(term, t);
      e.postDocs.push(pd.subarray(offs[t], offs[t + 1]));
      e.postTfs.push(pt.subarray(offs[t], offs[t + 1]));
    }
    const nD = o.docs.length;
    const cnt = new Int32Array(nD);
    for (let p = 0; p < total; p++) cnt[pd[p]]++;
    const dT: Int32Array[] = [];
    const dF: Float32Array[] = [];
    for (let i = 0; i < nD; i++) {
      dT.push(new Int32Array(cnt[i]));
      dF.push(new Float32Array(cnt[i]));
    }
    const fill = new Int32Array(nD);
    for (let t = 0; t < nT; t++) {
      for (let p = offs[t]; p < offs[t + 1]; p++) {
        const di = pd[p];
        dT[di][fill[di]] = t;
        dF[di][fill[di]] = pt[p];
        fill[di]++;
      }
    }
    for (let i = 0; i < nD; i++) {
      const src = o.docs[i];
      const chunk = src.c;
      const { stamps, itext } = e.computeStamps(chunk);
      const keys = (chunk.keys ?? []).map((k) => fold(k).trim()).filter(Boolean);
      const doc: Doc = {
        chunk,
        len: src.len,
        termIds: dT[i],
        tfs: dF[i],
        capTerms: src.cap,
        upTerms: src.up,
        keys,
        order: chunk.order ?? i,
        stamps,
        itext: itext === chunk.text ? '' : itext,
      };
      e.docs.push(doc);
      e.idToIdx.set(chunk.id, i);
      for (const c of src.cap) e.capDocs.set(c, (e.capDocs.get(c) ?? 0) + 1);
      for (const c of src.up) e.upDocs.set(c, (e.upDocs.get(c) ?? 0) + 1);
      for (const k of keys) {
        let s = e.keyMap.get(k);
        if (!s) e.keyMap.set(k, (s = new Set()));
        s.add(i);
      }
      e.registerStamps(i, stamps);
      e.minOrder = Math.min(e.minOrder, doc.order);
      e.maxOrder = Math.max(e.maxOrder, doc.order);
      e.liveCount++;
      e.totalLen += src.len;
    }
    e.seq = o.seq;
    return e;
  }

  // -- internals -------------------------------------------------------------

  private indexTrigrams(t: string, id: number): void {
    if (t.length >= 4 && t.length <= 30 && !UNSPACED_RE.test(t)) {
      for (const g of trigrams(t)) {
        const l = this.tri.get(g);
        if (l) l.push(id);
        else this.tri.set(g, [id]);
      }
    }
  }

  private newTerm(t: string): number {
    const id = this.termStr.length;
    this.termStr.push(t);
    this.postDocs.push([]);
    this.postTfs.push([]);
    this.termId.set(t, id);
    this.indexTrigrams(t, id);
    return id;
  }

  private idf(df: number): number {
    const N = this.liveCount;
    return Math.log(1 + (N - df + 0.5) / (df + 0.5));
  }

  private isEntity(term: string): boolean {
    if (this.manual.has(term)) return true;
    if (!this.cfg.autoEntities) return false;
    const tid = this.termId.get(term);
    if (tid === undefined) return false;
    const df = this.postDocs[tid].length;
    if (df === 0) return false;
    // Strong evidence: capitalised in the middle of sentences.
    const c = this.capDocs.get(term) ?? 0;
    if (c >= this.cfg.entityMinDocs && c / df >= this.cfg.entityMinRatio) return true;
    // Weaker evidence: names that only ever appear at the start of a sentence
    // ("Lyra betrayed ..."): always capitalised, rare, and not a sentence opener.
    const u = this.upDocs.get(term) ?? 0;
    return (
      u >= this.cfg.entityMinDocs &&
      u / df >= 0.8 &&
      term.length >= 3 &&
      df <= Math.max(8, this.liveCount * 0.15) &&
      !OPENERS.has(term) &&
      !isFunctionWord(term)
    );
  }

  private analysisOf(di: number): Analysis {
    const hit = this.acache.get(di);
    if (hit) return hit;
    const d = this.docs[di] as Doc;
    const toks: Tok[] = analyze(d.itext || d.chunk.text, { stemming: this.cfg.stemming, slang: this.cfg.slang });
    const a: Analysis = {
      surf: toks.map((t) => t.s),
      forms: toks.map((t) => (t.v.length ? [t.s, ...t.v] : [t.s])),
    };
    if (this.acache.size >= ANALYSIS_CACHE) {
      const first = this.acache.keys().next().value as number;
      this.acache.delete(first);
    }
    this.acache.set(di, a);
    return a;
  }

  private fuzzy(term: string): { term: string; sim: number }[] {
    const grams = trigrams(term);
    const shared = new Map<number, number>();
    for (const g of grams) {
      const list = this.tri.get(g);
      if (!list || list.length > MAX_TRIGRAM_LIST) continue;
      for (const id of list) shared.set(id, (shared.get(id) ?? 0) + 1);
    }

    // Trigrams cheaply nominate candidates; bounded edit distance makes the
    // final decision. This is more reliable for short names than dividing
    // shared trigram counts by raw character lengths.
    const maxEdits = term.length <= 8 ? 1 : 2;
    const out: { term: string; sim: number; df: number }[] = [];
    for (const id of shared.keys()) {
      const other = this.termStr[id];
      if (other === term || other.length < 4 || other.length > 30) continue;
      const df = this.postDocs[id].length;
      if (!df) continue;
      const distance = editDistanceWithin(term, other, maxEdits);
      if (distance > maxEdits) continue;
      const sim = 1 - distance / Math.max(term.length, other.length);
      if (sim >= this.cfg.fuzzyMinSim) out.push({ term: other, sim, df });
    }
    // At equal edit similarity, prefer the less common term to avoid expanding
    // a typo toward a generic high-frequency word.
    out.sort((a, b) => b.sim - a.sim || a.df - b.df || a.term.localeCompare(b.term));
    return out.slice(0, this.cfg.fuzzyMaxPerTerm);
  }

  private scoreTerms(q: Map<number, number>): { acc: Float64Array; touched: number[] } {
    const { k1, b, delta } = this.cfg;
    const acc = new Float64Array(this.docs.length);
    const seen = new Uint8Array(this.docs.length);
    const touched: number[] = [];
    const avg = this.totalLen / Math.max(1, this.liveCount);
    for (const [tid, wt] of q) {
      const pd = this.postDocs[tid];
      const pt = this.postTfs[tid];
      const idf = this.idf(pd.length);
      for (let i = 0; i < pd.length; i++) {
        const di = pd[i];
        const d = this.docs[di];
        if (!d) continue;
        const tf = pt[i];
        const s = idf * wt * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.len) / avg)) + delta);
        if (!seen[di]) {
          seen[di] = 1;
          touched.push(di);
        }
        acc[di] += s;
      }
    }
    return { acc, touched };
  }

  // -- search ----------------------------------------------------------------

  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const t0 = Date.now();
    const cfg = this.cfg;
    const N = this.liveCount;
    if (N === 0) return [];
    const W: Weights = { ...cfg.weights, ...(opts.weights ?? {}) };
    const limit = opts.limit ?? 60;
    const poolSize = Math.min(N, opts.pool ?? 150);
    const useSession = opts.session ?? cfg.sessionMemory;
    const stopOn = cfg.autoStopRatio > 0 && N >= 50;
    const exclude = new Set<number>();
    for (const id of opts.excludeIds ?? []) {
      const i = this.idToIdx.get(id);
      if (i !== undefined) exclude.add(i);
    }
    // The permission gate is applied before pseudo-relevance feedback as well as
    // candidate ranking. Otherwise an inaccessible private memory could still
    // influence PRF expansion and indirectly leak its vocabulary into results.
    const allowed = (di: number): boolean => {
      if (exclude.has(di)) return false;
      const doc = this.docs[di];
      if (!doc) return false;
      return !opts.candidateFilter || opts.candidateFilter(doc.chunk);
    };

    // 0. Scene: where and when is the story "now"?
    const full = opts.context ?? [];
    const tr = trackScene(full, { defaultYear: cfg.defaultYear ?? null, scene: opts.scene });
    const scene = tr.scene;
    const boundary = tr.boundary;
    const nowT: number | null = opts.now !== undefined ? opts.now : scene ? scene.t : null;

    // 1. Context pieces with decaying weights; older-scene messages count less.
    const ctx = full.slice(-cfg.contextTurns);
    const offset = full.length - ctx.length;
    const pieces: { text: string; w: number }[] = [{ text: stripHeaders(query), w: 1 }];
    for (let i = ctx.length - 1, age = 1; i >= 0; i--, age++) {
      const f = ctx[i].role === 'assistant' ? cfg.assistantFactor : 1;
      let wt = Math.pow(cfg.contextDecay, age) * f;
      if (offset + i <= boundary) wt *= cfg.oldSceneFactor;
      pieces.push({ text: stripHeaders(ctx[i].text), w: wt });
    }

    // 2. Term weights + context entities (+ session memory of active names).
    const tw = new Map<string, number>();
    const ctxEnt = new Map<string, number>();
    const latest = new Set<string>();
    pieces.forEach((p, pi) => {
      for (const t of new Set(tokenize(p.text))) {
        if (isFunctionWord(t)) continue;
        if (pi === 0) latest.add(t);
        tw.set(t, Math.min(2, (tw.get(t) ?? 0) + p.w));
        if (this.isEntity(t)) ctxEnt.set(t, Math.min(2, (ctxEnt.get(t) ?? 0) + p.w));
      }
    });
    const fresh = new Map(ctxEnt);
    if (useSession) {
      for (const [t, sw] of this.session) {
        const add = sw * cfg.sessionWeight;
        ctxEnt.set(t, Math.min(2, (ctxEnt.get(t) ?? 0) + add));
        if (!tw.has(t)) tw.set(t, add);
      }
    }

    // 3. Filter, boost entities, keep the most informative terms.
    const entries: { term: string; w: number; imp: number }[] = [];
    for (const [term, w0] of tw) {
      const tid = this.termId.get(term);
      const df = tid === undefined ? 0 : this.postDocs[tid].length;
      if (stopOn && df > N * cfg.autoStopRatio) continue;
      const w = ctxEnt.has(term) ? w0 * (1 + cfg.entityBoost) : w0;
      entries.push({ term, w, imp: w * (df ? this.idf(df) : 1) });
    }
    entries.sort((a, b) => b.imp - a.imp);
    entries.length = Math.min(entries.length, cfg.maxQueryTerms);

    // 4. Build id-weight map: exact + stems/slang + synonyms + fuzzy.
    const q = new Map<number, number>();
    const put = (term: string, wt: number): boolean => {
      const id = this.termId.get(term);
      if (id === undefined) return false;
      const df = this.postDocs[id].length;
      if (!df || (stopOn && df > N * cfg.autoStopRatio)) return false;
      q.set(id, Math.max(q.get(id) ?? 0, wt));
      return true;
    };
    const termToGroup = new Map<string, number>();
    const lexicalExpansions: LexicalExpansionTrace[] = [];
    let nGroups = 0;
    const fo = { stemming: cfg.stemming, slang: cfg.slang };
    for (const e of entries) {
      const trace: LexicalExpansionTrace['variants'] = [];
      if (put(e.term, e.w)) trace.push({ term: e.term, source: 'surface', weight: e.w });
      const isName = ctxEnt.has(e.term);
      let forms: string[] = [e.term];
      if (!isName && (cfg.stemming || cfg.slang)) {
        const qf = queryForms(e.term, fo);
        for (const v of qf.stems) {
          const weight = e.w * cfg.stemWeight;
          if (put(v, weight)) trace.push({ term: v, source: 'stem', weight });
        }
        for (const v of qf.slang) {
          const weight = e.w * cfg.stemWeight;
          if (put(v, weight)) trace.push({ term: v, source: 'slang', weight });
        }
        forms = [e.term, ...qf.stems, ...qf.slang];
      }
      if (!isName && cfg.synonyms) {
        for (const syn of this.synonymsOf(forms)) {
          const weight = e.w * cfg.synonymWeight;
          if (put(syn, weight)) trace.push({ term: syn, source: 'synonym', weight });
          for (const v of queryForms(syn, fo).stems) {
            const stemWeight = weight * cfg.stemWeight;
            if (put(v, stemWeight)) trace.push({ term: v, source: 'synonym-stem', weight: stemWeight });
          }
        }
      }
      if (cfg.fuzzy && e.term.length >= 4 && !UNSPACED_RE.test(e.term)) {
        for (const f of this.fuzzy(e.term)) {
          const weight = e.w * f.sim * cfg.fuzzyWeight;
          if (put(f.term, weight)) trace.push({ term: f.term, source: 'fuzzy', weight });
        }
      }
      if (trace.length) lexicalExpansions.push({ surface: e.term, variants: trace });
      if (latest.has(e.term)) {
        for (const f of forms) if (!termToGroup.has(f)) termToGroup.set(f, nGroups);
        nGroups++;
      }
    }

    // 5. First pass + pseudo-relevance feedback.
    let { acc, touched } = this.scoreTerms(q);
    if (cfg.prfDocs > 0 && touched.length > 1) {
      const top = touched.filter(allowed).sort((a, b) => acc[b] - acc[a]).slice(0, cfg.prfDocs);
      const cand = new Map<number, number>();
      for (const di of top) {
        const d = this.docs[di];
        if (!d) continue;
        for (let j = 0; j < d.termIds.length; j++) {
          const tid = d.termIds[j];
          if (q.has(tid)) continue;
          const df = this.postDocs[tid].length;
          if (df < 2 || (stopOn && df > N * cfg.autoStopRatio)) continue;
          if (isFunctionWord(this.termStr[tid])) continue;
          const tf = d.tfs[j];
          cand.set(tid, (cand.get(tid) ?? 0) + (tf / (tf + 1)) * this.idf(df));
        }
      }
      const best = Array.from(cand).sort((a, b) => b[1] - a[1]).slice(0, cfg.prfTerms);
      if (best.length) {
        const mx = best[0][1];
        for (const [tid, v] of best) q.set(tid, cfg.prfWeight * (v / mx));
        ({ acc, touched } = this.scoreTerms(q));
      }
    }

    // 6. Lexical candidates.
    const lexSorted = touched.filter(allowed).sort((a, b) => acc[b] - acc[a]).slice(0, poolSize);
    const maxLex = lexSorted.length ? acc[lexSorted[0]] || 1 : 1;
    const cands = new Map<number, { lex: number; vec: number }>();
    for (const di of lexSorted) cands.set(di, { lex: acc[di] / maxLex, vec: 0 });
    const pull = (di: number) => {
      if (allowed(di) && !cands.has(di)) cands.set(di, { lex: acc[di] / maxLex, vec: 0 });
    };

    // 7. Vector candidates (optional).
    let useVec = false;
    if (opts.vector && opts.vector.length) {
      const vtop = opts.vector.slice(0, poolSize);
      let mn = Infinity;
      let mx = -Infinity;
      for (const v of vtop) {
        mn = Math.min(mn, v.score);
        mx = Math.max(mx, v.score);
      }
      const span = mx - mn || 1;
      for (const v of vtop) {
        const di = this.idToIdx.get(v.id);
        if (di === undefined || !allowed(di)) continue;
        const c = cands.get(di) ?? { lex: acc[di] / maxLex, vec: 0 };
        c.vec = (v.score - mn) / span;
        cands.set(di, c);
        useVec = true;
      }
    }

    // 8. Time and place: targets, plus candidates that words alone would miss.
    const refs = parseTimeRefs(query, nowT, cfg.defaultYear ?? null);
    const targets = new Map<string, { pk: PlaceKey; w: number; mentioned: boolean }>();
    const addTarget = (pk: PlaceKey, w: number, mentioned: boolean) => {
      const key = pk.venue + '|' + pk.sub;
      const cur = targets.get(key);
      if (!cur || cur.w < w) targets.set(key, { pk, w, mentioned });
    };
    if (scene && scene.venue) addTarget(scene, cfg.scenePlaceWeight, false);
    if (this.venueDocs.size) {
      pieces.forEach((p, pi) => {
        const folded = fold(p.text);
        const found = this.findPlaces(folded, new Set(tokenize(p.text)));
        for (const [v, conf] of found) {
          const k = this.venueKey.get(v);
          if (k) addTarget(k, Math.min(1, conf * (pi === 0 ? 1 : p.w)), true);
        }
        if (pi === 0 && scene && scene.venue && this.subCount.size) {
          for (const sb of this.subCount.keys()) {
            if (sb.length >= 4 && containsKey(folded, sb)) {
              addTarget({ venue: scene.venue, vtoks: scene.vtoks, sub: sb, ptoks: new Set([...scene.ptoks, ...sb.split(' ')]) }, 0.9, true);
            }
          }
        }
      });
    }
    for (const r of refs) for (const di of this.nearestDated(r.t, cfg.timePull)) pull(di);
    for (const tg of targets.values()) {
      if (!tg.mentioned) continue;
      const set = this.venueDocs.get(tg.pk.venue);
      if (!set) continue;
      const ref = refs.length ? refs[0].t : nowT;
      const arr = Array.from(set);
      if (arr.length > cfg.placePull) {
        arr.sort((a, b) => {
          const ta = this.primaryT(this.docs[a] as Doc);
          const tb = this.primaryT(this.docs[b] as Doc);
          if (ref === null || ta === null || tb === null) return (this.docs[b] as Doc).order - (this.docs[a] as Doc).order;
          return Math.abs(ta - ref) - Math.abs(tb - ref);
        });
      }
      for (const di of arr.slice(0, cfg.placePull)) pull(di);
    }

    // 9. Keys.
    const keyW = new Map<number, number>();
    if (this.keyMap.size) {
      for (const p of pieces) {
        const norm = fold(p.text);
        for (const [k, idxs] of this.keyMap) {
          if (!containsKey(norm, k)) continue;
          for (const i of idxs) keyW.set(i, Math.max(keyW.get(i) ?? 0, p.w));
        }
      }
    }
    for (const i of keyW.keys()) pull(i);

    // 10. Cheap features for every candidate (no text analysis needed).
    const entIdf = (t: string) => {
      const tid = this.termId.get(t);
      return tid === undefined ? 1 : this.idf(Math.max(1, this.postDocs[tid].length));
    };
    let entTotal = 0;
    const entAcc = new Float64Array(this.docs.length);
    for (const [t, wt] of ctxEnt) {
      const tid = this.termId.get(t);
      const iw = wt * entIdf(t);
      entTotal += iw;
      if (tid === undefined) continue;
      const pd = this.postDocs[tid];
      for (let i = 0; i < pd.length; i++) entAcc[pd[i]] += iw;
    }
    const used = new Set<number>();
    for (const id of opts.recentlyUsedIds ?? []) {
      const i = this.idToIdx.get(id);
      if (i !== undefined) used.add(i);
    }
    const orderSpan = this.maxOrder - this.minOrder;
    const wVec = useVec ? W.vec : 0;
    const tgList = Array.from(targets.values());

    interface Item {
      idx: number;
      score: number;
      f: Features;
    }
    const items: Item[] = [];
    for (const [di, c] of cands) {
      const d = this.docs[di];
      if (!d) continue;
      const ent = entTotal > 0 ? Math.min(1, entAcc[di] / entTotal) : 0;
      const key = keyW.get(di) ?? 0;
      const rec = orderSpan > 0 ? (d.order - this.minOrder) / orderSpan : 0;
      const cont = used.has(di) ? 1 : 0;
      const kind = d.chunk.kind ? W.kindBoost[d.chunk.kind] ?? 0 : 0;

      let place = 0;
      if (tgList.length && d.stamps.length) {
        for (const s of d.stamps) for (const tg of tgList) place = Math.max(place, tg.w * placeSim(s, tg.pk));
      }
      let tprox = 0;
      if (refs.length && d.stamps.length) {
        for (const s of d.stamps) {
          if (s.t === null) continue;
          for (const r of refs) tprox = Math.max(tprox, Math.exp(-Math.abs(s.t - r.t) / r.sigma));
        }
      }
      let age = 0;
      let future = 0;
      const pt = nowT !== null ? this.primaryT(d) : null;
      if (nowT !== null && pt !== null) {
        const dt = nowT - pt;
        if (dt < -0.5) future = 1;
        else age = Math.exp(-Math.max(0, dt) / cfg.ageScaleDays);
      }

      const score =
        W.lex * c.lex + wVec * c.vec + W.ent * ent + W.key * key + W.rec * rec + W.cont * cont + kind +
        W.place * place + W.tprox * tprox + W.age * age - W.future * future;
      items.push({ idx: di, score, f: { lex: c.lex, vec: c.vec, ent, key, phrase: 0, prox: 0, rec, cont, place, tprox, age, future, kind } });
    }
    items.sort((a, b) => b.score - a.score);

    // 11. Expensive features (phrase, proximity) for the top candidates only.
    const qToks = tokenize(stripHeaders(query));
    const qBig = new Set<string>();
    for (let i = 0; i + 1 < qToks.length; i++) qBig.add(qToks[i] + ' ' + qToks[i + 1]);
    const deepN = Math.min(items.length, cfg.deepRerank);
    if (qBig.size || nGroups >= 2) {
      for (let i = 0; i < deepN; i++) {
        const it = items[i];
        const an = this.analysisOf(it.idx);
        let phrase = 0;
        if (qBig.size) {
          const db = new Set<string>();
          for (let j = 0; j + 1 < an.surf.length; j++) db.add(an.surf[j] + ' ' + an.surf[j + 1]);
          let hit = 0;
          for (const g of qBig) if (db.has(g)) hit++;
          phrase = hit / qBig.size;
        }
        const prox = proximity(an.forms, termToGroup, nGroups);
        it.f.phrase = phrase;
        it.f.prox = prox;
        it.score += W.phrase * phrase + W.prox * prox;
      }
      items.sort((a, b) => b.score - a.score);
    }

    // 12. MMR de-duplication over the top results (term-id sets, no text needed).
    const lambda = opts.mmrLambda ?? cfg.mmrLambda;
    let ordered: Item[];
    if (lambda >= 0.999 || items.length <= 1) {
      ordered = items.slice(0, limit);
    } else {
      const topN = Math.min(items.length, Math.max(cfg.mmrTop, Math.min(limit, 400)));
      const rest = items.slice(0, topN);
      const maxSim = new Float64Array(topN);
      const maxS = rest[0].score || 1;
      const alive = new Uint8Array(topN).fill(1);
      ordered = [];
      while (ordered.length < limit && ordered.length < topN) {
        let bi = -1;
        let bv = -Infinity;
        for (let i = 0; i < topN; i++) {
          if (!alive[i]) continue;
          const v = lambda * (rest[i].score / maxS) - (1 - lambda) * maxSim[i];
          if (v > bv) {
            bv = v;
            bi = i;
          }
        }
        if (bi < 0) break;
        alive[bi] = 0;
        const chosen = rest[bi];
        ordered.push(chosen);
        const ca = (this.docs[chosen.idx] as Doc).termIds;
        for (let i = 0; i < topN; i++) {
          if (!alive[i]) continue;
          const s = jaccardSorted((this.docs[rest[i].idx] as Doc).termIds, ca);
          if (s > maxSim[i]) maxSim[i] = s;
        }
      }
      for (let i = topN; i < items.length && ordered.length < limit; i++) ordered.push(items[i]);
    }

    // 13. Session memory: names mentioned this turn stay "active" for later turns.
    if (useSession) {
      for (const [t, sw] of this.session) {
        const nv = sw * cfg.sessionDecay;
        if (nv < 0.1) this.session.delete(t);
        else this.session.set(t, nv);
      }
      for (const [t, wt] of fresh) this.session.set(t, Math.max(this.session.get(t) ?? 0, Math.min(1, wt)));
    }

    opts.debug?.({
      scene,
      nowT,
      timeRefs: refs,
      places: tgList.map((x) => ({ venue: x.pk.venue, weight: x.w, mentioned: x.mentioned })),
      lexicalExpansions: lexicalExpansions.slice(0, 32),
      sceneBoundary: boundary,
      candidates: cands.size,
      ms: Date.now() - t0,
    });

    return ordered.map((it) => ({
      id: (this.docs[it.idx] as Doc).chunk.id,
      score: it.score,
      features: it.f,
    }));
  }
}

// ----------------------------------------------------------------------------
// Evaluation + auto-tuning
// ----------------------------------------------------------------------------

export interface EvalCase {
  query: string;
  context?: ContextMessage[];
  vector?: { id: string; score: number }[];
  /** Ids of the chunk(s) that SHOULD be found. */
  expected: string[];
}

export interface EvalReport {
  cases: number;
  /** Average share of expected chunks found within top-k. */
  recallAtK: Record<number, number>;
  /** Mean reciprocal rank of the first expected chunk. */
  mrr: number;
  failures: { query: string; expected: string[]; top: string[] }[];
}

export function evaluate(
  engine: LorebookSearch,
  cases: EvalCase[],
  ks: number[] = [1, 5, 10, 30],
  base: SearchOptions = {},
): EvalReport {
  const maxK = Math.max(...ks);
  const recall: Record<number, number> = {};
  for (const k of ks) recall[k] = 0;
  let mrr = 0;
  const failures: EvalReport['failures'] = [];
  for (const c of cases) {
    const hits = engine.search(c.query, { session: false, ...base, context: c.context, vector: c.vector, limit: maxK });
    const ids = hits.map((h) => h.id);
    const exp = new Set(c.expected);
    for (const k of ks) {
      const found = ids.slice(0, k).filter((i) => exp.has(i)).length;
      recall[k] += found / exp.size;
    }
    const first = ids.findIndex((i) => exp.has(i));
    if (first >= 0) mrr += 1 / (first + 1);
    if (first < 0 || first >= 5) failures.push({ query: c.query, expected: c.expected, top: ids.slice(0, 5) });
  }
  const n = Math.max(1, cases.length);
  for (const k of ks) recall[k] /= n;
  return { cases: cases.length, recallAtK: recall, mrr: mrr / n, failures };
}

/**
 * Coordinate-ascent tuner for the feature weights. Run it on a PC with 50+ of
 * your own labelled queries, then paste the returned weights into your config.
 * Keep some cases aside to check for over-fitting.
 */
export function tuneWeights(
  engine: LorebookSearch,
  cases: EvalCase[],
  o: { rounds?: number; base?: SearchOptions } = {},
): { weights: Weights; before: EvalReport; after: EvalReport } {
  const rounds = o.rounds ?? 2;
  const ks = [1, 5];
  const score = (w: Weights) => {
    const r = evaluate(engine, cases, ks, { ...(o.base ?? {}), weights: w });
    return 0.4 * r.mrr + 0.4 * r.recallAtK[5] + 0.2 * r.recallAtK[1];
  };
  let cur: Weights = { ...engine.cfg.weights };
  const before = evaluate(engine, cases, [1, 5, 10, 30], { ...(o.base ?? {}), weights: cur });
  let best = score(cur);
  const keys: (keyof Weights)[] = ['ent', 'key', 'phrase', 'prox', 'rec', 'cont', 'vec', 'place', 'tprox', 'age', 'future'];
  const grid = [0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2];
  for (let r = 0; r < rounds; r++) {
    let improved = false;
    for (const k of keys) {
      for (const v of grid) {
        if (v === (cur[k] as number)) continue;
        const trial: Weights = { ...cur, [k]: v };
        const s = score(trial);
        if (s > best + 1e-9) {
          best = s;
          cur = trial;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  const after = evaluate(engine, cases, [1, 5, 10, 30], { ...(o.base ?? {}), weights: cur });
  return { weights: cur, before, after };
}
;
  const set = new Set<string>();
  for (let i = 0; i + 3 <= p.length; i++) set.add(p.slice(i, i + 3));
  return Array.from(set);
}

/** Bounded optimal-string-alignment distance, including adjacent transpositions. */
function editDistanceWithin(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;

  for (let i = 1; i < rows; i++) {
    let rowMin = limit + 1;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > limit) return limit + 1;
  }
  return dp[a.length][b.length] <= limit ? dp[a.length][b.length] : limit + 1;
}

function jaccardSorted(a: Int32Array, b: Int32Array): number {
  let i = 0;
  let j = 0;
  let inter = 0;
  while (i < a.length && j < b.length) {
    const x = a[i];
    const y = b[j];
    if (x === y) {
      inter++;
      i++;
      j++;
    } else if (x < y) i++;
    else j++;
  }
  const uni = a.length + b.length - inter;
  return uni ? inter / uni : 0;
}

/** Proximity of matched query groups inside a document (1 = all adjacent). */
function proximity(forms: string[][], termToGroup: Map<string, number>, nGroups: number): number {
  if (nGroups < 2) return 0;
  const evPos: number[] = [];
  const evGrp: number[] = [];
  const matched = new Set<number>();
  for (let p = 0; p < forms.length; p++) {
    let seen: Set<number> | null = null;
    for (const f of forms[p]) {
      const g = termToGroup.get(f);
      if (g === undefined) continue;
      if (!seen) seen = new Set();
      if (seen.has(g)) continue;
      seen.add(g);
      evPos.push(p);
      evGrp.push(g);
      matched.add(g);
    }
  }
  const M = matched.size;
  if (M < 2) return 0;
  const cnt = new Map<number, number>();
  let have = 0;
  let best = Infinity;
  let l = 0;
  for (let r = 0; r < evPos.length; r++) {
    const g = evGrp[r];
    const c = (cnt.get(g) ?? 0) + 1;
    cnt.set(g, c);
    if (c === 1) have++;
    while (have === M) {
      best = Math.min(best, evPos[r] - evPos[l] + 1);
      const gl = evGrp[l];
      const cl = (cnt.get(gl) ?? 1) - 1;
      cnt.set(gl, cl);
      if (cl === 0) have--;
      l++;
    }
  }
  return (M / nGroups) * (1 / (1 + Math.max(0, best - M) / 8));
}

/** Removes whole scene headers (date + place) so they don't act as query words. */
function stripHeaders(text: string): string {
  const st = parseStamps(text, { max: 8 });
  if (!st.length) return text;
  let out = '';
  let pos = 0;
  for (const s of st) {
    if (s.start < pos) continue;
    out += text.slice(pos, s.start) + ' ';
    pos = s.end;
  }
  return out + text.slice(pos);
}

// ----------------------------------------------------------------------------
// Engine
// ----------------------------------------------------------------------------

interface Doc {
  chunk: Chunk;
  len: number;
  /** Sorted term ids and their weights. */
  termIds: Int32Array;
  tfs: Float32Array;
  capTerms: string[];
  upTerms: string[];
  keys: string[];
  order: number;
  stamps: Stamp[];
  /** Text actually indexed (scene dates removed). */
  itext: string;
}

interface Analysis {
  surf: string[];
  forms: string[][];
}

type IntList = number[] | Int32Array;
type FloatList = number[] | Float32Array;

const MAX_TRIGRAM_LIST = 3000;
const ANALYSIS_CACHE = 400;

export interface Snapshot {
  meta: string;
  bin: ArrayBuffer;
}

export class LorebookSearch {
  readonly cfg: Config;

  private termId = new Map<string, number>();
  private termStr: string[] = [];
  private postDocs: IntList[] = [];
  private postTfs: FloatList[] = [];
  private docs: (Doc | undefined)[] = [];
  private idToIdx = new Map<string, number>();
  private liveCount = 0;
  private totalLen = 0;
  private seq = 0;
  private minOrder = Infinity;
  private maxOrder = -Infinity;

  private tri = new Map<string, number[]>();
  private capDocs = new Map<string, number>();
  private upDocs = new Map<string, number>();
  private manual = new Set<string>();
  private manualRaw: string[] = [];
  private keyMap = new Map<string, Set<number>>();

  private synGroups: string[][] = [];
  private synMap = new Map<string, number[]>();
  private userSyn: string[][] = [];

  private session = new Map<string, number>();
  private acache = new Map<number, Analysis>();

  // time / place registries
  private venueDocs = new Map<string, Set<number>>();
  private venueKey = new Map<string, PlaceKey>();
  private venueTok = new Map<string, Set<string>>();
  private subCount = new Map<string, number>();
  private datedDirty = true;
  private dT = new Float64Array(0);
  private dIdx = new Int32Array(0);

  constructor(config: Partial<Config> = {}) {
    this.cfg = {
      ...DEFAULT_CONFIG,
      ...config,
      weights: { ...DEFAULT_WEIGHTS, ...(config.weights ?? {}) },
    };
    if (this.cfg.seedSynonyms) for (const g of SEED_SYNONYMS) this.registerSynonyms(g);
  }

  get size(): number {
    return this.liveCount;
  }

  has(id: string): boolean {
    return this.idToIdx.has(id);
  }

  getChunk(id: string): Chunk | undefined {
    const i = this.idToIdx.get(id);
    return i === undefined ? undefined : this.docs[i]?.chunk;
  }

  /** Scene headers (time + place) found in a chunk. */
  stampsOf(id: string): Stamp[] {
    const i = this.idToIdx.get(id);
    return i === undefined ? [] : this.docs[i]?.stamps ?? [];
  }

  /** Names that should always count as entities (characters, places, items, aliases). */
  addEntities(names: string[]): void {
    for (const n of names) {
      this.manualRaw.push(n);
      for (const t of tokenize(n)) this.manual.add(t);
    }
  }

  /** Your own synonym groups (any languages), e.g. [["kael","sir kael","the knight"]]. Single words work best. */
  addSynonyms(groups: string[][]): void {
    for (const g of groups) {
      this.userSyn.push(g);
      this.registerSynonyms(g);
    }
  }

  private registerSynonyms(group: string[]): void {
    const members = Array.from(new Set(group.map((m) => fold(m).trim()).filter((m) => m && !/\s/.test(m))));
    if (members.length < 2) return;
    const gid = this.synGroups.length;
    this.synGroups.push(members);
    for (const m of members) {
      const l = this.synMap.get(m);
      if (l) l.push(gid);
      else this.synMap.set(m, [gid]);
    }
  }

  private synonymsOf(forms: string[]): string[] {
    const out = new Set<string>();
    const self = new Set(forms);
    for (const f of forms) {
      const gids = this.synMap.get(f);
      if (!gids) continue;
      for (const g of gids) for (const m of this.synGroups[g]) if (!self.has(m)) out.add(m);
    }
    return Array.from(out);
  }

  /** Forget which names were "active" in recent turns (call when a new chat/scene starts). */
  resetSession(): void {
    this.session.clear();
  }

  addMany(chunks: Chunk[]): void {
    for (const c of chunks) this.add(c);
  }

  /** Same as addMany but yields to the event loop so the UI never freezes. */
  async addManyAsync(
    chunks: Chunk[],
    o: { batch?: number; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<void> {
    const batch = o.batch ?? 250;
    for (let i = 0; i < chunks.length; i += batch) {
      const end = Math.min(chunks.length, i + batch);
      for (let j = i; j < end; j++) this.add(chunks[j]);
      o.onProgress?.(end, chunks.length);
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  /**
   * Freezes posting lists into typed arrays (about half the memory, faster scans).
   * Call once after bulk loading. Later add/remove still works.
   */
  compact(): void {
    for (let t = 0; t < this.postDocs.length; t++) {
      if (Array.isArray(this.postDocs[t])) {
        this.postDocs[t] = Int32Array.from(this.postDocs[t]);
        this.postTfs[t] = Float32Array.from(this.postTfs[t]);
      }
    }
    this.acache.clear();
  }

  private thaw(tid: number): void {
    if (!Array.isArray(this.postDocs[tid])) {
      this.postDocs[tid] = Array.from(this.postDocs[tid]);
      this.postTfs[tid] = Array.from(this.postTfs[tid]);
    }
  }

  // -- stamps / places -------------------------------------------------------

  private computeStamps(chunk: Chunk): { stamps: Stamp[]; itext: string } {
    const o = { defaultYear: this.cfg.defaultYear ?? null };
    const head = chunk.header ? parseStamps(chunk.header, { max: 1, ...o }) : [];
    const body = parseStamps(chunk.text, { max: 4, ...o });
    return {
      stamps: [...head, ...body].slice(0, 5),
      itext: this.cfg.stripDates && body.length ? stripDates(chunk.text, body) : chunk.text,
    };
  }

  private registerStamps(idx: number, stamps: Stamp[]): void {
    const venues = new Set<string>();
    const subs = new Set<string>();
    for (const s of stamps) {
      if (s.venue) venues.add(s.venue);
      if (s.sub) subs.add(s.sub);
    }
    for (const v of venues) {
      let set = this.venueDocs.get(v);
      if (!set) {
        this.venueDocs.set(v, (set = new Set()));
        const s = stamps.find((x) => x.venue === v) as Stamp;
        this.venueKey.set(v, { venue: v, vtoks: s.vtoks, sub: '', ptoks: s.vtoks });
        for (const t of s.vtoks) {
          let ts = this.venueTok.get(t);
          if (!ts) this.venueTok.set(t, (ts = new Set()));
          ts.add(v);
        }
      }
      set.add(idx);
    }
    for (const sb of subs) this.subCount.set(sb, (this.subCount.get(sb) ?? 0) + 1);
    this.datedDirty = true;
  }

  private unregisterStamps(idx: number, stamps: Stamp[]): void {
    const venues = new Set<string>();
    const subs = new Set<string>();
    for (const s of stamps) {
      if (s.venue) venues.add(s.venue);
      if (s.sub) subs.add(s.sub);
    }
    for (const v of venues) {
      const set = this.venueDocs.get(v);
      if (!set) continue;
      set.delete(idx);
      if (!set.size) {
        this.venueDocs.delete(v);
        const k = this.venueKey.get(v);
        this.venueKey.delete(v);
        if (k) {
          for (const t of k.vtoks) {
            const ts = this.venueTok.get(t);
            if (ts) {
              ts.delete(v);
              if (!ts.size) this.venueTok.delete(t);
            }
          }
        }
      }
    }
    for (const sb of subs) {
      const n = (this.subCount.get(sb) ?? 0) - 1;
      if (n > 0) this.subCount.set(sb, n);
      else this.subCount.delete(sb);
    }
    this.datedDirty = true;
  }

  private primaryT(d: Doc): number | null {
    for (const s of d.stamps) if (s.t !== null) return s.t;
    return null;
  }

  private rebuildDated(): void {
    if (!this.datedDirty) return;
    const pairs: [number, number][] = [];
    for (let i = 0; i < this.docs.length; i++) {
      const d = this.docs[i];
      if (!d) continue;
      const t = this.primaryT(d);
      if (t !== null) pairs.push([t, i]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    this.dT = Float64Array.from(pairs, (p) => p[0]);
    this.dIdx = Int32Array.from(pairs, (p) => p[1]);
    this.datedDirty = false;
  }

  /** The k chunks dated closest to time t. */
  private nearestDated(t: number, k: number): number[] {
    this.rebuildDated();
    const n = this.dT.length;
    if (!n) return [];
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.dT[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    let l = lo - 1;
    let r = lo;
    const out: number[] = [];
    while (out.length < k && (l >= 0 || r < n)) {
      const dl = l >= 0 ? t - this.dT[l] : Infinity;
      const dr = r < n ? this.dT[r] - t : Infinity;
      if (dl <= dr) out.push(this.dIdx[l--]);
      else out.push(this.dIdx[r++]);
    }
    return out;
  }

  /** Known venues mentioned in a (folded) text, with confidence 0..1. */
  private findPlaces(folded: string, toks: Set<string>): Map<string, number> {
    const out = new Map<string, number>();
    for (const v of this.venueDocs.keys()) {
      if (v.length >= 4 && containsKey(folded, v)) out.set(v, 1);
    }
    const matched = new Map<string, number>();
    const unique = new Set<string>();
    for (const t of toks) {
      const vs = this.venueTok.get(t);
      if (!vs) continue;
      const w = 1 / vs.size;
      for (const v of vs) {
        matched.set(v, (matched.get(v) ?? 0) + w);
        if (vs.size === 1 && t.length >= 4) unique.add(v);
      }
    }
    for (const [v, m] of matched) {
      if (out.has(v)) continue;
      const k = this.venueKey.get(v);
      if (!k) continue;
      let total = 0;
      for (const t of k.vtoks) total += 1 / (this.venueTok.get(t)?.size ?? 1);
      const conf = Math.max(total ? m / total : 0, unique.has(v) ? 0.7 : 0);
      if (conf >= 0.6) out.set(v, conf);
    }
    return out;
  }

  // -- add / remove ----------------------------------------------------------

  /** Add a chunk. If the id already exists it is replaced (so this is also "update"). */
  add(chunk: Chunk): void {
    if (this.idToIdx.has(chunk.id)) this.remove(chunk.id);
    const idx = this.docs.length;
    const { stamps, itext } = this.computeStamps(chunk);
    const aopt = { stemming: this.cfg.stemming, slang: this.cfg.slang };
    const toks = analyze(itext, aopt);
    const titleToks = chunk.title ? analyze(chunk.title, aopt) : [];

    const counts = new Map<number, number>();
    const bump = (t: string, by: number) => {
      let id = this.termId.get(t);
      if (id === undefined) id = this.newTerm(t);
      counts.set(id, (counts.get(id) ?? 0) + by);
    };
    for (const t of titleToks) {
      bump(t.s, this.cfg.titleBoost);
      for (const v of t.v) bump(v, this.cfg.titleBoost);
    }
    for (const t of toks) {
      bump(t.s, 1);
      for (const v of t.v) bump(v, 1);
    }

    const ids = Array.from(counts.keys()).sort((a, b) => a - b);
    const termIds = Int32Array.from(ids);
    const tfs = Float32Array.from(ids, (id) => counts.get(id) as number);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      this.thaw(id);
      (this.postDocs[id] as number[]).push(idx);
      (this.postTfs[id] as number[]).push(tfs[i]);
    }

    const capSet = new Set<string>();
    const upSet = new Set<string>();
    if (this.cfg.autoEntities) {
      for (const t of toks) {
        if (UNSPACED_RE.test(t.s)) continue;
        if (t.cap) capSet.add(t.s);
        if (t.up) upSet.add(t.s);
      }
    }
    const capTerms = Array.from(capSet);
    const upTerms = Array.from(upSet);
    for (const c of capTerms) this.capDocs.set(c, (this.capDocs.get(c) ?? 0) + 1);
    for (const c of upTerms) this.upDocs.set(c, (this.upDocs.get(c) ?? 0) + 1);

    const keys = (chunk.keys ?? []).map((k) => fold(k).trim()).filter(Boolean);
    for (const k of keys) {
      let s = this.keyMap.get(k);
      if (!s) this.keyMap.set(k, (s = new Set()));
      s.add(idx);
    }

    const order = chunk.order ?? this.seq++;
    this.minOrder = Math.min(this.minOrder, order);
    this.maxOrder = Math.max(this.maxOrder, order);

    const len = toks.length + titleToks.length;
    this.docs.push({ chunk, len, termIds, tfs, capTerms, upTerms, keys, order, stamps, itext: itext === chunk.text ? '' : itext });
    this.idToIdx.set(chunk.id, idx);
    this.registerStamps(idx, stamps);
    this.liveCount++;
    this.totalLen += len;
  }

  remove(id: string): boolean {
    const idx = this.idToIdx.get(id);
    if (idx === undefined) return false;
    const d = this.docs[idx];
    if (!d) return false;
    for (const tid of d.termIds) {
      this.thaw(tid);
      const pd = this.postDocs[tid] as number[];
      const pt = this.postTfs[tid] as number[];
      const p = pd.indexOf(idx);
      if (p >= 0) {
        const last = pd.length - 1;
        pd[p] = pd[last];
        pt[p] = pt[last];
        pd.pop();
        pt.pop();
      }
    }
    for (const c of d.capTerms) {
      const n = (this.capDocs.get(c) ?? 0) - 1;
      if (n > 0) this.capDocs.set(c, n);
      else this.capDocs.delete(c);
    }
    for (const c of d.upTerms) {
      const n = (this.upDocs.get(c) ?? 0) - 1;
      if (n > 0) this.upDocs.set(c, n);
      else this.upDocs.delete(c);
    }
    for (const k of d.keys) {
      const s = this.keyMap.get(k);
      if (s) {
        s.delete(idx);
        if (!s.size) this.keyMap.delete(k);
      }
    }
    this.unregisterStamps(idx, d.stamps);
    this.docs[idx] = undefined;
    this.acache.delete(idx);
    this.idToIdx.delete(id);
    this.liveCount--;
    this.totalLen -= d.len;
    return true;
  }

  // -- persistence -----------------------------------------------------------

  /** Chunks + your custom entities/synonyms as JSON. The index is rebuilt on load. */
  toJSON(): string {
    const chunks: Chunk[] = [];
    for (const d of this.docs) if (d) chunks.push({ ...d.chunk, order: d.order });
    return JSON.stringify({ v: 2, chunks, entities: this.manualRaw, synonyms: this.userSyn });
  }

  static fromJSON(json: string, config: Partial<Config> = {}): LorebookSearch {
    const o = JSON.parse(json) as { chunks: Chunk[]; entities?: string[]; synonyms?: string[][] };
    const e = new LorebookSearch(config);
    if (o.entities?.length) e.addEntities(o.entities);
    if (o.synonyms?.length) e.addSynonyms(o.synonyms);
    e.addMany(o.chunks);
    return e;
  }

  /**
   * Full index snapshot (metadata JSON + binary postings). Loading it skips all
   * text analysis, so a 5 MB lorebook starts in a fraction of the build time.
   * Store `meta` and `bin` as two files / blobs. Rebuild from chunks if the
   * engine version or analysis settings (stemming, slang, stripDates) change.
   */
  snapshot(): Snapshot {
    const remap = new Int32Array(this.docs.length).fill(-1);
    const live: number[] = [];
    for (let i = 0; i < this.docs.length; i++) {
      if (this.docs[i]) {
        remap[i] = live.length;
        live.push(i);
      }
    }
    const nT = this.termStr.length;
    let total = 0;
    for (let t = 0; t < nT; t++) total += this.postDocs[t].length;
    const buf = new ArrayBuffer((nT + 1) * 4 + total * 8);
    const offs = new Int32Array(buf, 0, nT + 1);
    const pd = new Int32Array(buf, (nT + 1) * 4, total);
    const pt = new Float32Array(buf, (nT + 1) * 4 + total * 4, total);
    let p = 0;
    for (let t = 0; t < nT; t++) {
      offs[t] = p;
      const a = this.postDocs[t];
      const b = this.postTfs[t];
      for (let i = 0; i < a.length; i++) {
        pd[p] = remap[a[i]];
        pt[p] = b[i];
        p++;
      }
    }
    offs[nT] = p;
    const meta = JSON.stringify({
      v: 3,
      nT,
      total,
      terms: this.termStr,
      docs: live.map((i) => {
        const d = this.docs[i] as Doc;
        return { c: { ...d.chunk, order: d.order }, len: d.len, cap: d.capTerms, up: d.upTerms };
      }),
      entities: this.manualRaw,
      synonyms: this.userSyn,
      seq: this.seq,
    });
    return { meta, bin: buf };
  }

  static fromSnapshot(snap: Snapshot, config: Partial<Config> = {}): LorebookSearch {
    const o = JSON.parse(snap.meta) as {
      v: number;
      nT: number;
      total: number;
      terms: string[];
      docs: { c: Chunk; len: number; cap: string[]; up: string[] }[];
      entities: string[];
      synonyms: string[][];
      seq: number;
    };
    if (o.v !== 3) throw new Error('Unsupported snapshot version');
    const e = new LorebookSearch(config);
    if (o.entities?.length) e.addEntities(o.entities);
    if (o.synonyms?.length) e.addSynonyms(o.synonyms);
    const { nT, total } = o;
    const offs = new Int32Array(snap.bin, 0, nT + 1);
    const pd = new Int32Array(snap.bin, (nT + 1) * 4, total);
    const pt = new Float32Array(snap.bin, (nT + 1) * 4 + total * 4, total);

    for (let t = 0; t < nT; t++) {
      const term = o.terms[t];
      e.termStr.push(term);
      e.termId.set(term, t);
      e.indexTrigrams(term, t);
      e.postDocs.push(pd.subarray(offs[t], offs[t + 1]));
      e.postTfs.push(pt.subarray(offs[t], offs[t + 1]));
    }
    const nD = o.docs.length;
    const cnt = new Int32Array(nD);
    for (let p = 0; p < total; p++) cnt[pd[p]]++;
    const dT: Int32Array[] = [];
    const dF: Float32Array[] = [];
    for (let i = 0; i < nD; i++) {
      dT.push(new Int32Array(cnt[i]));
      dF.push(new Float32Array(cnt[i]));
    }
    const fill = new Int32Array(nD);
    for (let t = 0; t < nT; t++) {
      for (let p = offs[t]; p < offs[t + 1]; p++) {
        const di = pd[p];
        dT[di][fill[di]] = t;
        dF[di][fill[di]] = pt[p];
        fill[di]++;
      }
    }
    for (let i = 0; i < nD; i++) {
      const src = o.docs[i];
      const chunk = src.c;
      const { stamps, itext } = e.computeStamps(chunk);
      const keys = (chunk.keys ?? []).map((k) => fold(k).trim()).filter(Boolean);
      const doc: Doc = {
        chunk,
        len: src.len,
        termIds: dT[i],
        tfs: dF[i],
        capTerms: src.cap,
        upTerms: src.up,
        keys,
        order: chunk.order ?? i,
        stamps,
        itext: itext === chunk.text ? '' : itext,
      };
      e.docs.push(doc);
      e.idToIdx.set(chunk.id, i);
      for (const c of src.cap) e.capDocs.set(c, (e.capDocs.get(c) ?? 0) + 1);
      for (const c of src.up) e.upDocs.set(c, (e.upDocs.get(c) ?? 0) + 1);
      for (const k of keys) {
        let s = e.keyMap.get(k);
        if (!s) e.keyMap.set(k, (s = new Set()));
        s.add(i);
      }
      e.registerStamps(i, stamps);
      e.minOrder = Math.min(e.minOrder, doc.order);
      e.maxOrder = Math.max(e.maxOrder, doc.order);
      e.liveCount++;
      e.totalLen += src.len;
    }
    e.seq = o.seq;
    return e;
  }

  // -- internals -------------------------------------------------------------

  private indexTrigrams(t: string, id: number): void {
    if (t.length >= 4 && t.length <= 30 && !UNSPACED_RE.test(t)) {
      for (const g of trigrams(t)) {
        const l = this.tri.get(g);
        if (l) l.push(id);
        else this.tri.set(g, [id]);
      }
    }
  }

  private newTerm(t: string): number {
    const id = this.termStr.length;
    this.termStr.push(t);
    this.postDocs.push([]);
    this.postTfs.push([]);
    this.termId.set(t, id);
    this.indexTrigrams(t, id);
    return id;
  }

  private idf(df: number): number {
    const N = this.liveCount;
    return Math.log(1 + (N - df + 0.5) / (df + 0.5));
  }

  private isEntity(term: string): boolean {
    if (this.manual.has(term)) return true;
    if (!this.cfg.autoEntities) return false;
    const tid = this.termId.get(term);
    if (tid === undefined) return false;
    const df = this.postDocs[tid].length;
    if (df === 0) return false;
    // Strong evidence: capitalised in the middle of sentences.
    const c = this.capDocs.get(term) ?? 0;
    if (c >= this.cfg.entityMinDocs && c / df >= this.cfg.entityMinRatio) return true;
    // Weaker evidence: names that only ever appear at the start of a sentence
    // ("Lyra betrayed ..."): always capitalised, rare, and not a sentence opener.
    const u = this.upDocs.get(term) ?? 0;
    return (
      u >= this.cfg.entityMinDocs &&
      u / df >= 0.8 &&
      term.length >= 3 &&
      df <= Math.max(8, this.liveCount * 0.15) &&
      !OPENERS.has(term) &&
      !isFunctionWord(term)
    );
  }

  private analysisOf(di: number): Analysis {
    const hit = this.acache.get(di);
    if (hit) return hit;
    const d = this.docs[di] as Doc;
    const toks: Tok[] = analyze(d.itext || d.chunk.text, { stemming: this.cfg.stemming, slang: this.cfg.slang });
    const a: Analysis = {
      surf: toks.map((t) => t.s),
      forms: toks.map((t) => (t.v.length ? [t.s, ...t.v] : [t.s])),
    };
    if (this.acache.size >= ANALYSIS_CACHE) {
      const first = this.acache.keys().next().value as number;
      this.acache.delete(first);
    }
    this.acache.set(di, a);
    return a;
  }

  private fuzzy(term: string): { term: string; sim: number }[] {
    const grams = trigrams(term);
    const shared = new Map<number, number>();
    for (const g of grams) {
      const lst = this.tri.get(g);
      if (!lst || lst.length > MAX_TRIGRAM_LIST) continue;
      for (const id of lst) shared.set(id, (shared.get(id) ?? 0) + 1);
    }
    const out: { term: string; sim: number; df: number }[] = [];
    for (const [id, n] of shared) {
      const other = this.termStr[id];
      if (other === term) continue;
      const df = this.postDocs[id].length;
      if (!df) continue;
      const sim = (2 * n) / (term.length + other.length);
      if (sim >= this.cfg.fuzzyMinSim) out.push({ term: other, sim, df });
    }
    out.sort((a, b) => b.sim - a.sim || b.df - a.df);
    return out.slice(0, this.cfg.fuzzyMaxPerTerm);
  }

  private scoreTerms(q: Map<number, number>): { acc: Float64Array; touched: number[] } {
    const { k1, b, delta } = this.cfg;
    const acc = new Float64Array(this.docs.length);
    const seen = new Uint8Array(this.docs.length);
    const touched: number[] = [];
    const avg = this.totalLen / Math.max(1, this.liveCount);
    for (const [tid, wt] of q) {
      const pd = this.postDocs[tid];
      const pt = this.postTfs[tid];
      const idf = this.idf(pd.length);
      for (let i = 0; i < pd.length; i++) {
        const di = pd[i];
        const d = this.docs[di];
        if (!d) continue;
        const tf = pt[i];
        const s = idf * wt * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.len) / avg)) + delta);
        if (!seen[di]) {
          seen[di] = 1;
          touched.push(di);
        }
        acc[di] += s;
      }
    }
    return { acc, touched };
  }

  // -- search ----------------------------------------------------------------

  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const t0 = Date.now();
    const cfg = this.cfg;
    const N = this.liveCount;
    if (N === 0) return [];
    const W: Weights = { ...cfg.weights, ...(opts.weights ?? {}) };
    const limit = opts.limit ?? 60;
    const poolSize = Math.min(N, opts.pool ?? 150);
    const useSession = opts.session ?? cfg.sessionMemory;
    const stopOn = cfg.autoStopRatio > 0 && N >= 50;
    const exclude = new Set<number>();
    for (const id of opts.excludeIds ?? []) {
      const i = this.idToIdx.get(id);
      if (i !== undefined) exclude.add(i);
    }
    // The permission gate is applied before pseudo-relevance feedback as well as
    // candidate ranking. Otherwise an inaccessible private memory could still
    // influence PRF expansion and indirectly leak its vocabulary into results.
    const allowed = (di: number): boolean => {
      if (exclude.has(di)) return false;
      const doc = this.docs[di];
      if (!doc) return false;
      return !opts.candidateFilter || opts.candidateFilter(doc.chunk);
    };

    // 0. Scene: where and when is the story "now"?
    const full = opts.context ?? [];
    const tr = trackScene(full, { defaultYear: cfg.defaultYear ?? null, scene: opts.scene });
    const scene = tr.scene;
    const boundary = tr.boundary;
    const nowT: number | null = opts.now !== undefined ? opts.now : scene ? scene.t : null;

    // 1. Context pieces with decaying weights; older-scene messages count less.
    const ctx = full.slice(-cfg.contextTurns);
    const offset = full.length - ctx.length;
    const pieces: { text: string; w: number }[] = [{ text: stripHeaders(query), w: 1 }];
    for (let i = ctx.length - 1, age = 1; i >= 0; i--, age++) {
      const f = ctx[i].role === 'assistant' ? cfg.assistantFactor : 1;
      let wt = Math.pow(cfg.contextDecay, age) * f;
      if (offset + i <= boundary) wt *= cfg.oldSceneFactor;
      pieces.push({ text: stripHeaders(ctx[i].text), w: wt });
    }

    // 2. Term weights + context entities (+ session memory of active names).
    const tw = new Map<string, number>();
    const ctxEnt = new Map<string, number>();
    const latest = new Set<string>();
    pieces.forEach((p, pi) => {
      for (const t of new Set(tokenize(p.text))) {
        if (isFunctionWord(t)) continue;
        if (pi === 0) latest.add(t);
        tw.set(t, Math.min(2, (tw.get(t) ?? 0) + p.w));
        if (this.isEntity(t)) ctxEnt.set(t, Math.min(2, (ctxEnt.get(t) ?? 0) + p.w));
      }
    });
    const fresh = new Map(ctxEnt);
    if (useSession) {
      for (const [t, sw] of this.session) {
        const add = sw * cfg.sessionWeight;
        ctxEnt.set(t, Math.min(2, (ctxEnt.get(t) ?? 0) + add));
        if (!tw.has(t)) tw.set(t, add);
      }
    }

    // 3. Filter, boost entities, keep the most informative terms.
    const entries: { term: string; w: number; imp: number }[] = [];
    for (const [term, w0] of tw) {
      const tid = this.termId.get(term);
      const df = tid === undefined ? 0 : this.postDocs[tid].length;
      if (stopOn && df > N * cfg.autoStopRatio) continue;
      const w = ctxEnt.has(term) ? w0 * (1 + cfg.entityBoost) : w0;
      entries.push({ term, w, imp: w * (df ? this.idf(df) : 1) });
    }
    entries.sort((a, b) => b.imp - a.imp);
    entries.length = Math.min(entries.length, cfg.maxQueryTerms);

    // 4. Build id-weight map: exact + stems/slang + synonyms + fuzzy.
    const q = new Map<number, number>();
    const put = (term: string, wt: number) => {
      const id = this.termId.get(term);
      if (id === undefined) return;
      const df = this.postDocs[id].length;
      if (!df || (stopOn && df > N * cfg.autoStopRatio)) return;
      q.set(id, Math.max(q.get(id) ?? 0, wt));
    };
    const termToGroup = new Map<string, number>();
    let nGroups = 0;
    const fo = { stemming: cfg.stemming, slang: cfg.slang };
    for (const e of entries) {
      put(e.term, e.w);
      const isName = ctxEnt.has(e.term);
      let forms: string[] = [e.term];
      if (!isName && (cfg.stemming || cfg.slang)) {
        const qf = queryForms(e.term, fo);
        for (const v of qf.stems) put(v, e.w * cfg.stemWeight);
        for (const v of qf.slang) put(v, e.w * cfg.stemWeight);
        forms = [e.term, ...qf.stems, ...qf.slang];
      }
      if (!isName && cfg.synonyms) {
        for (const syn of this.synonymsOf(forms)) {
          put(syn, e.w * cfg.synonymWeight);
          for (const v of queryForms(syn, fo).stems) put(v, e.w * cfg.synonymWeight * cfg.stemWeight);
        }
      }
      if (cfg.fuzzy && e.term.length >= 4 && !UNSPACED_RE.test(e.term)) {
        for (const f of this.fuzzy(e.term)) put(f.term, e.w * f.sim * cfg.fuzzyWeight);
      }
      if (latest.has(e.term)) {
        for (const f of forms) if (!termToGroup.has(f)) termToGroup.set(f, nGroups);
        nGroups++;
      }
    }

    // 5. First pass + pseudo-relevance feedback.
    let { acc, touched } = this.scoreTerms(q);
    if (cfg.prfDocs > 0 && touched.length > 1) {
      const top = touched.filter(allowed).sort((a, b) => acc[b] - acc[a]).slice(0, cfg.prfDocs);
      const cand = new Map<number, number>();
      for (const di of top) {
        const d = this.docs[di];
        if (!d) continue;
        for (let j = 0; j < d.termIds.length; j++) {
          const tid = d.termIds[j];
          if (q.has(tid)) continue;
          const df = this.postDocs[tid].length;
          if (df < 2 || (stopOn && df > N * cfg.autoStopRatio)) continue;
          if (isFunctionWord(this.termStr[tid])) continue;
          const tf = d.tfs[j];
          cand.set(tid, (cand.get(tid) ?? 0) + (tf / (tf + 1)) * this.idf(df));
        }
      }
      const best = Array.from(cand).sort((a, b) => b[1] - a[1]).slice(0, cfg.prfTerms);
      if (best.length) {
        const mx = best[0][1];
        for (const [tid, v] of best) q.set(tid, cfg.prfWeight * (v / mx));
        ({ acc, touched } = this.scoreTerms(q));
      }
    }

    // 6. Lexical candidates.
    const lexSorted = touched.filter(allowed).sort((a, b) => acc[b] - acc[a]).slice(0, poolSize);
    const maxLex = lexSorted.length ? acc[lexSorted[0]] || 1 : 1;
    const cands = new Map<number, { lex: number; vec: number }>();
    for (const di of lexSorted) cands.set(di, { lex: acc[di] / maxLex, vec: 0 });
    const pull = (di: number) => {
      if (allowed(di) && !cands.has(di)) cands.set(di, { lex: acc[di] / maxLex, vec: 0 });
    };

    // 7. Vector candidates (optional).
    let useVec = false;
    if (opts.vector && opts.vector.length) {
      const vtop = opts.vector.slice(0, poolSize);
      let mn = Infinity;
      let mx = -Infinity;
      for (const v of vtop) {
        mn = Math.min(mn, v.score);
        mx = Math.max(mx, v.score);
      }
      const span = mx - mn || 1;
      for (const v of vtop) {
        const di = this.idToIdx.get(v.id);
        if (di === undefined || !allowed(di)) continue;
        const c = cands.get(di) ?? { lex: acc[di] / maxLex, vec: 0 };
        c.vec = (v.score - mn) / span;
        cands.set(di, c);
        useVec = true;
      }
    }

    // 8. Time and place: targets, plus candidates that words alone would miss.
    const refs = parseTimeRefs(query, nowT, cfg.defaultYear ?? null);
    const targets = new Map<string, { pk: PlaceKey; w: number; mentioned: boolean }>();
    const addTarget = (pk: PlaceKey, w: number, mentioned: boolean) => {
      const key = pk.venue + '|' + pk.sub;
      const cur = targets.get(key);
      if (!cur || cur.w < w) targets.set(key, { pk, w, mentioned });
    };
    if (scene && scene.venue) addTarget(scene, cfg.scenePlaceWeight, false);
    if (this.venueDocs.size) {
      pieces.forEach((p, pi) => {
        const folded = fold(p.text);
        const found = this.findPlaces(folded, new Set(tokenize(p.text)));
        for (const [v, conf] of found) {
          const k = this.venueKey.get(v);
          if (k) addTarget(k, Math.min(1, conf * (pi === 0 ? 1 : p.w)), true);
        }
        if (pi === 0 && scene && scene.venue && this.subCount.size) {
          for (const sb of this.subCount.keys()) {
            if (sb.length >= 4 && containsKey(folded, sb)) {
              addTarget({ venue: scene.venue, vtoks: scene.vtoks, sub: sb, ptoks: new Set([...scene.ptoks, ...sb.split(' ')]) }, 0.9, true);
            }
          }
        }
      });
    }
    for (const r of refs) for (const di of this.nearestDated(r.t, cfg.timePull)) pull(di);
    for (const tg of targets.values()) {
      if (!tg.mentioned) continue;
      const set = this.venueDocs.get(tg.pk.venue);
      if (!set) continue;
      const ref = refs.length ? refs[0].t : nowT;
      const arr = Array.from(set);
      if (arr.length > cfg.placePull) {
        arr.sort((a, b) => {
          const ta = this.primaryT(this.docs[a] as Doc);
          const tb = this.primaryT(this.docs[b] as Doc);
          if (ref === null || ta === null || tb === null) return (this.docs[b] as Doc).order - (this.docs[a] as Doc).order;
          return Math.abs(ta - ref) - Math.abs(tb - ref);
        });
      }
      for (const di of arr.slice(0, cfg.placePull)) pull(di);
    }

    // 9. Keys.
    const keyW = new Map<number, number>();
    if (this.keyMap.size) {
      for (const p of pieces) {
        const norm = fold(p.text);
        for (const [k, idxs] of this.keyMap) {
          if (!containsKey(norm, k)) continue;
          for (const i of idxs) keyW.set(i, Math.max(keyW.get(i) ?? 0, p.w));
        }
      }
    }
    for (const i of keyW.keys()) pull(i);

    // 10. Cheap features for every candidate (no text analysis needed).
    const entIdf = (t: string) => {
      const tid = this.termId.get(t);
      return tid === undefined ? 1 : this.idf(Math.max(1, this.postDocs[tid].length));
    };
    let entTotal = 0;
    const entAcc = new Float64Array(this.docs.length);
    for (const [t, wt] of ctxEnt) {
      const tid = this.termId.get(t);
      const iw = wt * entIdf(t);
      entTotal += iw;
      if (tid === undefined) continue;
      const pd = this.postDocs[tid];
      for (let i = 0; i < pd.length; i++) entAcc[pd[i]] += iw;
    }
    const used = new Set<number>();
    for (const id of opts.recentlyUsedIds ?? []) {
      const i = this.idToIdx.get(id);
      if (i !== undefined) used.add(i);
    }
    const orderSpan = this.maxOrder - this.minOrder;
    const wVec = useVec ? W.vec : 0;
    const tgList = Array.from(targets.values());

    interface Item {
      idx: number;
      score: number;
      f: Features;
    }
    const items: Item[] = [];
    for (const [di, c] of cands) {
      const d = this.docs[di];
      if (!d) continue;
      const ent = entTotal > 0 ? Math.min(1, entAcc[di] / entTotal) : 0;
      const key = keyW.get(di) ?? 0;
      const rec = orderSpan > 0 ? (d.order - this.minOrder) / orderSpan : 0;
      const cont = used.has(di) ? 1 : 0;
      const kind = d.chunk.kind ? W.kindBoost[d.chunk.kind] ?? 0 : 0;

      let place = 0;
      if (tgList.length && d.stamps.length) {
        for (const s of d.stamps) for (const tg of tgList) place = Math.max(place, tg.w * placeSim(s, tg.pk));
      }
      let tprox = 0;
      if (refs.length && d.stamps.length) {
        for (const s of d.stamps) {
          if (s.t === null) continue;
          for (const r of refs) tprox = Math.max(tprox, Math.exp(-Math.abs(s.t - r.t) / r.sigma));
        }
      }
      let age = 0;
      let future = 0;
      const pt = nowT !== null ? this.primaryT(d) : null;
      if (nowT !== null && pt !== null) {
        const dt = nowT - pt;
        if (dt < -0.5) future = 1;
        else age = Math.exp(-Math.max(0, dt) / cfg.ageScaleDays);
      }

      const score =
        W.lex * c.lex + wVec * c.vec + W.ent * ent + W.key * key + W.rec * rec + W.cont * cont + kind +
        W.place * place + W.tprox * tprox + W.age * age - W.future * future;
      items.push({ idx: di, score, f: { lex: c.lex, vec: c.vec, ent, key, phrase: 0, prox: 0, rec, cont, place, tprox, age, future, kind } });
    }
    items.sort((a, b) => b.score - a.score);

    // 11. Expensive features (phrase, proximity) for the top candidates only.
    const qToks = tokenize(stripHeaders(query));
    const qBig = new Set<string>();
    for (let i = 0; i + 1 < qToks.length; i++) qBig.add(qToks[i] + ' ' + qToks[i + 1]);
    const deepN = Math.min(items.length, cfg.deepRerank);
    if (qBig.size || nGroups >= 2) {
      for (let i = 0; i < deepN; i++) {
        const it = items[i];
        const an = this.analysisOf(it.idx);
        let phrase = 0;
        if (qBig.size) {
          const db = new Set<string>();
          for (let j = 0; j + 1 < an.surf.length; j++) db.add(an.surf[j] + ' ' + an.surf[j + 1]);
          let hit = 0;
          for (const g of qBig) if (db.has(g)) hit++;
          phrase = hit / qBig.size;
        }
        const prox = proximity(an.forms, termToGroup, nGroups);
        it.f.phrase = phrase;
        it.f.prox = prox;
        it.score += W.phrase * phrase + W.prox * prox;
      }
      items.sort((a, b) => b.score - a.score);
    }

    // 12. MMR de-duplication over the top results (term-id sets, no text needed).
    const lambda = opts.mmrLambda ?? cfg.mmrLambda;
    let ordered: Item[];
    if (lambda >= 0.999 || items.length <= 1) {
      ordered = items.slice(0, limit);
    } else {
      const topN = Math.min(items.length, Math.max(cfg.mmrTop, Math.min(limit, 400)));
      const rest = items.slice(0, topN);
      const maxSim = new Float64Array(topN);
      const maxS = rest[0].score || 1;
      const alive = new Uint8Array(topN).fill(1);
      ordered = [];
      while (ordered.length < limit && ordered.length < topN) {
        let bi = -1;
        let bv = -Infinity;
        for (let i = 0; i < topN; i++) {
          if (!alive[i]) continue;
          const v = lambda * (rest[i].score / maxS) - (1 - lambda) * maxSim[i];
          if (v > bv) {
            bv = v;
            bi = i;
          }
        }
        if (bi < 0) break;
        alive[bi] = 0;
        const chosen = rest[bi];
        ordered.push(chosen);
        const ca = (this.docs[chosen.idx] as Doc).termIds;
        for (let i = 0; i < topN; i++) {
          if (!alive[i]) continue;
          const s = jaccardSorted((this.docs[rest[i].idx] as Doc).termIds, ca);
          if (s > maxSim[i]) maxSim[i] = s;
        }
      }
      for (let i = topN; i < items.length && ordered.length < limit; i++) ordered.push(items[i]);
    }

    // 13. Session memory: names mentioned this turn stay "active" for later turns.
    if (useSession) {
      for (const [t, sw] of this.session) {
        const nv = sw * cfg.sessionDecay;
        if (nv < 0.1) this.session.delete(t);
        else this.session.set(t, nv);
      }
      for (const [t, wt] of fresh) this.session.set(t, Math.max(this.session.get(t) ?? 0, Math.min(1, wt)));
    }

    opts.debug?.({
      scene,
      nowT,
      timeRefs: refs,
      places: tgList.map((x) => ({ venue: x.pk.venue, weight: x.w, mentioned: x.mentioned })),
      sceneBoundary: boundary,
      candidates: cands.size,
      ms: Date.now() - t0,
    });

    return ordered.map((it) => ({
      id: (this.docs[it.idx] as Doc).chunk.id,
      score: it.score,
      features: it.f,
    }));
  }
}

// ----------------------------------------------------------------------------
// Evaluation + auto-tuning
// ----------------------------------------------------------------------------

export interface EvalCase {
  query: string;
  context?: ContextMessage[];
  vector?: { id: string; score: number }[];
  /** Ids of the chunk(s) that SHOULD be found. */
  expected: string[];
}

export interface EvalReport {
  cases: number;
  /** Average share of expected chunks found within top-k. */
  recallAtK: Record<number, number>;
  /** Mean reciprocal rank of the first expected chunk. */
  mrr: number;
  failures: { query: string; expected: string[]; top: string[] }[];
}

export function evaluate(
  engine: LorebookSearch,
  cases: EvalCase[],
  ks: number[] = [1, 5, 10, 30],
  base: SearchOptions = {},
): EvalReport {
  const maxK = Math.max(...ks);
  const recall: Record<number, number> = {};
  for (const k of ks) recall[k] = 0;
  let mrr = 0;
  const failures: EvalReport['failures'] = [];
  for (const c of cases) {
    const hits = engine.search(c.query, { session: false, ...base, context: c.context, vector: c.vector, limit: maxK });
    const ids = hits.map((h) => h.id);
    const exp = new Set(c.expected);
    for (const k of ks) {
      const found = ids.slice(0, k).filter((i) => exp.has(i)).length;
      recall[k] += found / exp.size;
    }
    const first = ids.findIndex((i) => exp.has(i));
    if (first >= 0) mrr += 1 / (first + 1);
    if (first < 0 || first >= 5) failures.push({ query: c.query, expected: c.expected, top: ids.slice(0, 5) });
  }
  const n = Math.max(1, cases.length);
  for (const k of ks) recall[k] /= n;
  return { cases: cases.length, recallAtK: recall, mrr: mrr / n, failures };
}

/**
 * Coordinate-ascent tuner for the feature weights. Run it on a PC with 50+ of
 * your own labelled queries, then paste the returned weights into your config.
 * Keep some cases aside to check for over-fitting.
 */
export function tuneWeights(
  engine: LorebookSearch,
  cases: EvalCase[],
  o: { rounds?: number; base?: SearchOptions } = {},
): { weights: Weights; before: EvalReport; after: EvalReport } {
  const rounds = o.rounds ?? 2;
  const ks = [1, 5];
  const score = (w: Weights) => {
    const r = evaluate(engine, cases, ks, { ...(o.base ?? {}), weights: w });
    return 0.4 * r.mrr + 0.4 * r.recallAtK[5] + 0.2 * r.recallAtK[1];
  };
  let cur: Weights = { ...engine.cfg.weights };
  const before = evaluate(engine, cases, [1, 5, 10, 30], { ...(o.base ?? {}), weights: cur });
  let best = score(cur);
  const keys: (keyof Weights)[] = ['ent', 'key', 'phrase', 'prox', 'rec', 'cont', 'vec', 'place', 'tprox', 'age', 'future'];
  const grid = [0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2];
  for (let r = 0; r < rounds; r++) {
    let improved = false;
    for (const k of keys) {
      for (const v of grid) {
        if (v === (cur[k] as number)) continue;
        const trial: Weights = { ...cur, [k]: v };
        const s = score(trial);
        if (s > best + 1e-9) {
          best = s;
          cur = trial;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  const after = evaluate(engine, cases, [1, 5, 10, 30], { ...(o.base ?? {}), weights: cur });
  return { weights: cur, before, after };
}
