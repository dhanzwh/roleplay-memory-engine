/**
 * contextPlanner.ts — fills the model's context window according to your
 * "lorebook vs. recent messages" slider.
 *
 *   usable   = maxContextTokens - maxOutputTokens - fixedTokens - tokens(query)
 *   lore     = usable * loreShare            (e.g. 0.40)
 *   history  = usable - lore                 (e.g. 0.60)
 *
 * If one side cannot use its whole share (short chat, small lorebook) the
 * unused tokens flow to the other side, so the window is still filled.
 *
 * The planner also makes the memory block time- and place-aware: memories are
 * searched with the current scene, shown in story order, and labelled with how
 * long ago they happened and whether they happened at the current place.
 */

import { LorebookSearch } from './lorebookSearch';
import type { SearchOptions, SearchInfo, ChunkKnowledgeMetadata } from './lorebookSearch';
import { estimateTokens, relLabel, placeSim } from './scene';
import { fold } from './lang';
import type { Stamp } from './scene';
import { findActiveCharacters, renderAssetRecord } from './entityCatalog';
import { searchCatalogBM25F, searchRoleplayHybrid } from './hybridRetrieval'; // Imports structured entity search and the second-stage hybrid retrieval pipeline.
import type { RankedSearchHit } from './hybridRetrieval'; // Uses the extended hit shape only when optional ranking diagnostics are requested.
import type { LambdaMARTModel, RankFeatureWeights } from './learningToRank'; // Defines the optional loaded model and heuristic overrides accepted by planContext().
import type { RoleplayKnowledgeGraph } from './knowledgeGraph';
import type { LorebookCatalog, AssetRecord, CharacterRecord, CharacterRelationshipFact } from './entityCatalog';
import { parseRoleplayInput } from './roleplayInput';
import type { RoleplayInputAnalysis } from './roleplayInput';

export interface ChatMessageSegment {
  /** Stable segment ID; use it as Chunk.source for summaries of only this segment. */
  id?: string;
  text: string;
  /** Audience/per-character provenance for this exact part of the message. */
  knowledge?: ChunkKnowledgeMetadata;
}

export interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system' | string;
  text: string;
  /** Knowledge metadata for a message whose entire text has one audience. */
  knowledge?: ChunkKnowledgeMetadata;
  /** Use segments when one assistant reply contains public narration and private dialogue. */
  segments?: ChatMessageSegment[];
}

/** Structured canonical facts for characters; missing facts are simply omitted. */
export interface CharacterProfile {
  id?: string;
  name: string;
  aliases?: string[];
  age?: string | number;
  role?: string;
  description?: string;
  traits?: string[];
  relationships?: string[];
  /** Structured, identity-linked family/household relationships with optional NPC knowledge boundaries. */
  relationshipFacts?: CharacterRelationshipFact[];
  /** Explicit speaker-specific forms of address; these are not aliases or personal names. */
  addressing?: string[];
  facts?: string[];
  /** Optional ordering hint when two characters are equally active. */
  priority?: number;
  /** Optional catalogue-backed identity, useful when merging hand-curated profiles. */
  canonicalId?: string;
}

export interface PlannedCharacter {
  id: string;
  name: string;
  rendered: string;
  tokens: number;
  relevance: number;
  visibility: 'full' | 'partial' | 'identity-only';
}

export interface PlannedAsset {
  id: string;
  name: string;
  rendered: string;
  tokens: number;
  relevance: number;
  ownerId?: string;
  ownerName?: string;
  scope: string;
}

export interface PlanInput {
  /** Your "max context" setting, in tokens. */
  maxContextTokens: number;
  /** Your "max AI output" setting; this much is kept free. */
  maxOutputTokens: number;
  /** Lorebook share of the usable window, 0..1 (0.4 = 40% lorebook, 60% recent messages). */
  loreShare: number;
  /** The latest user message (counted as fixed; not part of `messages`). */
  query: string;
  /** Chat history, oldest -> newest, WITHOUT the latest user message. */
  messages: ChatMessage[];
  /** Tokens you already spend on system prompt, persona, pinned notes ... */
  fixedTokens?: number;
  /** Your real tokenizer if you have one; otherwise a Latin-text estimate is used. */
  countTokens?: (s: string) => number;
  /** Let unused tokens of one side flow to the other. Default true. */
  spillover?: boolean;
  /** Optional embedding results [{id, score}] to fuse with the keyword search. */
  vector?: { id: string; score: number }[];
  /** Override the detected scene (e.g. from your own app state). */
  scene?: Stamp | null;
  /** Only these roles count as "recent messages" (default: all). */
  historyRoles?: string[];
  /** Cut the newest message from its start when it alone exceeds the history budget. Default true. */
  truncateNewest?: boolean;
  /** Per-message formatting overhead in tokens (role tags etc.). Default 4. */
  messageOverhead?: number;
  /** Memory order in the prompt. Default 'chronological'. */
  loreOrder?: 'chronological' | 'relevance';
  /** Prefix each memory with "[3 hari lalu • lokasi sama]". Default true. */
  annotate?: boolean;
  lang?: 'id' | 'en';
  /** Intro line above the memories. */
  loreIntro?: string;
  /**
   * Stop adding memories whose score falls below this share of the best score
   * (0.2 = 20%). Default 0: fill the whole lorebook budget.
   */
  minRelativeScore?: number;
  /** Structured profiles inserted before event memories when their names are active. */
  characters?: CharacterProfile[];
  /** Parsed local entity and inventory catalogue built from the lorebook source. */
  catalog?: LorebookCatalog;
  /** Explicit inventory records can be supplied without a full catalogue. */
  assets?: AssetRecord[];
  /** Optional per-character knowledge ledger. Required for strict knowledge isolation. */
  knowledgeGraph?: RoleplayKnowledgeGraph;
  /** NPC whose in-character knowledge is being assembled. Strict filtering activates when set. */
  perspectiveCharacterId?: string;
  /** For a shared multi-NPC prompt, every listed speaker must know a memory. */
  speakerCharacterIds?: string[];
  /** Character identities the POV actually recognizes or was explicitly introduced to. */
  recognizedCharacterIds?: string[];
  visibleAssetIds?: string[];
  /** Defaults to strict when a perspective/speaker is provided, otherwise off. */
  knowledgeIsolation?: 'off' | 'strict';
  /** Maximum number of active character profiles to inject. Default 8. */
  maxCharacterProfiles?: number;
  /** Share of the lore budget reserved for profiles when characters are active. Default 0.18. */
  characterReserveRatio?: number;
  /** Explicit profile budget override in tokens. */
  characterBudgetTokens?: number;
  /** Share of lore budget reserved for relevant asset records. Default 0.12. */
  assetReserveRatio?: number;
  /** Explicit asset budget override in tokens. */
  assetBudgetTokens?: number;
  /** Maximum relevant inventory records to inject. Default 12. */
  maxAssets?: number;
  /** How many recent messages are scanned for active character names. Default 8. */
  characterContextTurns?: number;
  /** Optional trained LambdaMART model; only supply a model trained on your own judged roleplay queries. */
  rankerModel?: LambdaMARTModel;
  /** Chooses the second-stage ranking method; defaults to LambdaMART when a model is supplied, otherwise heuristic. */
  rankerMode?: 'heuristic' | 'lambdamart' | 'rrf';
  /** Optional baseline weight overrides for the no-training-data heuristic ranker. */
  rankerWeights?: RankFeatureWeights;
  /** Set true to return candidate IDs and feature vectors for manual relevance labelling; no memory text is added to diagnostics. */
  captureRankingDiagnostics?: boolean;
  /** Extra first-stage search options (weights, mmrLambda, excludeIds, recentlyUsedIds ...). */
  search?: Partial<SearchOptions>;
}

export interface PlannedMemory {
  id: string;
  text: string;
  /** What is actually put into the prompt for this memory (label + text). */
  rendered: string;
  tokens: number;
  score: number;
  stamp?: Stamp;
  label: string;
}

export interface PlanResult {
  /** Recent messages to put in the prompt, oldest -> newest. */
  history: ChatMessage[];
  /** Selected memories in prompt order. */
  memories: PlannedMemory[];
  /** Active character profiles, placed before historical event memories. */
  characters: PlannedCharacter[];
  /** Relevant, owner/scope-aware inventory records, placed before event memories. */
  assets: PlannedAsset[];
  /** Ready-to-paste memory block (intro + memories). */
  loreText: string;
  scene: Stamp | null;
  budget: {
    maxContextTokens: number;
    maxOutputTokens: number;
    fixedTokens: number;
    queryTokens: number;
    usable: number;
    loreShare: number;
    loreBudget: number;
    historyBudget: number;
    loreUsed: number;
    historyUsed: number;
    /** Tokens that moved between the two sides because one had spare room. */
    spilledToLore: number;
    spilledToHistory: number;
    /** Unused tokens after everything (usually small). */
    unused: number;
    messagesIncluded: number;
    messagesTotal: number;
    memoriesIncluded: number;
    memoriesConsidered: number;
    charactersIncluded: number;
    assetsIncluded: number;
    tokenCountEstimated: boolean;
  };
  search: SearchInfo | null;
  /** Retrieval-only structural analysis. The original query remains unchanged. */
  inputAnalysis: RoleplayInputAnalysis;
  /** Optional second-stage ranking diagnostics for offline evaluation and human-labelled training. */
  ranking?: { mode: 'heuristic' | 'lambdamart' | 'rrf'; trainedModelUsed: boolean; candidates: { id: string; score: number; features: RankedSearchHit['ranking']['features'] }[] }; // Carries optional permission-filtered diagnostics for offline evaluation and human-labelled training.
  knowledge: {
    mode: 'off' | 'strict';
    perspectiveCharacterIds: string[];
    blockedMemories: number;
    blockedHistoryMessages: number;
    warning?: string;
  };
}

const INTRO_ID =
  'Memori yang relevan (kanon, urut waktu). Gunakan untuk nama, tempat, waktu, dan kejadian lampau. Jika sesuatu tidak ada di memori atau chat terbaru, jangan mengarang.';
const INTRO_EN =
  'Relevant memories (canon, in story order). Use them for names, places, times and past events. If something is not in the memories or the recent chat, do not invent it.';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function phraseOccurs(text: string, phrase: string): boolean {
  const p = fold(phrase).trim();
  if (p.length < 2) return false;
  const h = fold(text);
  // Name/alias matching uses both left and right Unicode word boundaries.
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(p)}(?=$|[^\\p{L}\\p{N}])`, 'u');
  try {
    return pattern.test(h);
  } catch {
    return (` ${h} `).includes(` ${p} `);
  }
}

function augmentCatalogFromKnowledgeGraph(
  catalog: LorebookCatalog | undefined,
  graph: RoleplayKnowledgeGraph | undefined,
): LorebookCatalog | undefined {
  if (!graph) return catalog;
  const characters = new Map((catalog?.characters ?? []).map(c => [c.id, c]));
  for (const c of graph.allCharacterProfiles()) characters.set(c.id, c);
  const assets = new Map((catalog?.assets ?? []).map(a => [a.id, a]));
  for (const a of graph.allAssetRecords()) assets.set(a.id, a);
  const characterList = [...characters.values()];
  const assetList = [...assets.values()];
  return {
    characters: characterList,
    assets: assetList,
    warnings: catalog?.warnings ?? [],
    stats: {
      characters: characterList.length,
      assets: assetList.length,
      bytes: catalog?.stats.bytes ?? 0,
      lines: catalog?.stats.lines ?? 0,
    },
  };
}

function profileText(profile: CharacterProfile, hasIndonesianAddressCue = false): string {
  const lines = [`[Character profile: ${profile.name}]`, `Name: ${profile.name}`];
  lines.push(`NAME AND ADDRESSING: Treat "${profile.name}" as this character's canonical personal name and the default way to refer to or address them in ordinary narration and familiar dialogue. Their role/title is descriptive status, not a replacement name. Use a title or honorific only when the speaker's relationship, established address custom, or scene formality naturally calls for it; do not use it as a repetitive stock vocative or let it crowd out the canonical name across a scene. Preserve established aliases when context supports them. An honorific or kinship term is not a given name and must not be mistaken for one.`);
  const add = (label: string, value: unknown) => {
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) return;
    lines.push(`${label}: ${Array.isArray(value) ? value.join('; ') : String(value)}`);
  };
  add('Aliases', profile.aliases?.filter(alias => !/^(?:abang|mas)$/iu.test(alias.trim())));
  add('Age', profile.age);
  add('Role', profile.role);
  add('Description', profile.description);
  add('Traits', profile.traits);
  add('Relationships', profile.relationships);
  if (profile.relationshipFacts?.length) {
    const facts = profile.relationshipFacts.map(fact => {
      const flags = [fact.biological ? 'biological' : '', fact.coResident ? 'co-resident household' : ''].filter(Boolean).join(', ');
      return `${profile.name} → ${fact.relatedCharacterName}: ${fact.relationship}${flags ? ` (${flags})` : ''}.${fact.details ? ` ${fact.details}` : ''}`;
    });
    add('Explicit family and household relationship facts', facts);
    if (profile.relationshipFacts.some(fact => fact.biological && /\b(?:mother|father|parent|son|daughter|child)\b/i.test(fact.relationship))) {
      lines.push('KINSHIP IDENTITY RULE: Preserve explicitly recorded biological parent-child relationships. Do not replace a biological parent with an aunt/uncle or other courtesy-family title. A step-parent, caregiver, or co-resident household member is not automatically a biological parent. A parent cousin or other relative is not automatically the child aunt/uncle when a direct biological parent relationship is explicitly recorded. A child can know their biological parent even while living in another household.');
    }
    const maternalParents = profile.relationshipFacts.filter(fact => fact.biological && /\b(?:biological mother|mother|ibu kandung|ibu biologis)\b/i.test(fact.relationship));
    for (const fact of maternalParents) {
      lines.push(`DIRECT MATERNAL ADDRESS: When ${profile.name} speaks directly to ${fact.relatedCharacterName}, address her as his/her mother using "Mama" or "Ibu", unless a different maternal form is explicitly established. Never call this person "Tante" or "Aunty". A cousin relationship to another parent does not override this direct biological mother-child relationship.`);
    }
    const paternalParents = profile.relationshipFacts.filter(fact => fact.biological && /\b(?:biological father|father|ayah kandung|ayah biologis)\b/i.test(fact.relationship));
    for (const fact of paternalParents) {
      lines.push(`DIRECT PATERNAL ADDRESS: When ${profile.name} speaks directly to ${fact.relatedCharacterName}, address him as his/her father using "Ayah" or "Papa", unless a different paternal form is explicitly established. Do not replace the parent role with an uncle/courtesy-family title.`);
    }
    const adoptiveParents = profile.relationshipFacts.filter(fact => fact.parentStatus === 'adoptive' || /\\b(?:adoptive mother|adoptive father|adoptive parent|anak angkat|ibu angkat|ayah angkat)\\b/i.test(fact.relationship));
    for (const fact of adoptiveParents) {
      lines.push(`ADOPTIVE PARENT BOND: ${fact.relatedCharacterName} is an explicitly established adoptive parent of ${profile.name}, not a biological parent. Preserve this meaningful parent-child bond without erasing or replacing any separately recorded biological parent. Do not describe the adoption as guardianship.`);
      if (/\\b(?:adoptive mother|ibu angkat)\\b/i.test(fact.relationship)) {
        lines.push(`ADOPTIVE MATERNAL ADDRESS: When ${profile.name} speaks directly to ${fact.relatedCharacterName}, use an established maternal form such as "Mama", "Ibu", or the family's explicitly recorded address. Do not claim this person is the biological mother unless a separate biological-parent fact says so.`);
      }
      if (/\\b(?:adoptive father|ayah angkat)\\b/i.test(fact.relationship)) {
        lines.push(`ADOPTIVE PATERNAL ADDRESS: When ${profile.name} speaks directly to ${fact.relatedCharacterName}, use an established paternal form such as "Ayah" or "Papa". Do not claim this person is the biological father unless a separate biological-parent fact says so.`);
      }
    }
    const guardians = profile.relationshipFacts.filter(fact => fact.parentStatus === 'legal-guardian' || /\\b(?:legal guardian|guardian|wali hukum|wali sah|ward)\\b/i.test(fact.relationship));
    for (const fact of guardians) {
      lines.push(`LEGAL GUARDIANSHIP: ${fact.relatedCharacterName} is the explicitly recorded legal guardian of ${profile.name}. Guardianship is a legal responsibility, not proof of biological or adoptive parentage; do not invent a mother/father title or replace any separately recorded parent relationship.`);
    }
    const stepParents = profile.relationshipFacts.filter(fact => !fact.biological && /\\b(?:stepmother|stepfather|ibu tiri|ayah tiri|father's wife|mother's husband)\\b/i.test(fact.relationship));
    for (const fact of stepParents) {
      lines.push(`STEP-PARENT BOND: ${fact.relatedCharacterName} is an established step-parent/household parent of ${profile.name}, not a biological parent. Preserve any affectionate, established form of address in the fact details (for example "Bunda"); do not flatten this relationship into a stranger or imply that a non-biological parent cannot be loved as family.`);
    }
  }
  add('Established forms of address', profile.addressing);
  const addressEvidence = [...(profile.addressing ?? []), ...(profile.relationships ?? []), ...(profile.facts ?? []), ...(profile.aliases ?? []), profile.description ?? ''].join(' '); // Detects explicit Indonesian kinship-address context without treating these terms as identity aliases.
  if (hasIndonesianAddressCue || /\b(?:abang|mas)\b/iu.test(addressEvidence)) lines.push(`INDONESIAN KINSHIP ADDRESS: "Abang" and "Mas" are forms of address/honorifics here, not personal names. Use at most one before the canonical personal name; never stack them as "Mas Abang ${profile.name}". Preserve the family's explicitly established form of address when speaking as family. A speaker whose established Javanese register uses "Mas" may instead say "Mas ${profile.name}". Do not treat "Abang" as this character's first or given name, and never use both "Mas" and "Abang" to address this same person in one sentence.`); // Prevents synonymous honorific stacking while preserving speaker-specific cultural register.
  add('Known facts', profile.facts);
  return lines.join('\n');
}

function activeProfiles(input: PlanInput, count: (s: string) => number, perspectiveIds: string[], strictKnowledge: boolean): PlannedCharacter[] {
  const profileMap = new Map<string, CharacterProfile>();
  for (const c of input.catalog?.characters ?? []) {
    profileMap.set(c.id, {
      id: c.id, name: c.name, aliases: c.aliases, age: c.age, role: c.role,
      relationships: c.relationships, relationshipFacts: c.relationshipFacts, addressing: c.addressing, facts: c.facts, description: c.facts.slice(0, 3).join(' '),
    });
  }
  for (const p of input.characters ?? []) {
    const key = p.canonicalId ?? p.id ?? `character:${fold(p.name).replace(/[^\p{L}\p{N}]+/gu, '-')}`;
    profileMap.set(key, p);
  }
  const profiles = [...profileMap.values()];
  if (!profiles.length || (strictKnowledge && perspectiveIds.length === 0)) return [];
  const turns = Math.max(0, input.characterContextTurns ?? 8);
  const recent = input.messages.slice(-turns);
  const haystacks = [
    { text: input.query, weight: 3 },
    ...recent.slice().reverse().map((m, i) => ({
      text: m.text,
      weight: Math.pow(0.82, i + 1) * (m.role === 'assistant' ? 1 : 1.1),
    })),
  ];
  const firstNames = new Map<string, number>();
  for (const p of profiles) {
    const first = fold(p.name).split(' ')[0];
    if (first) firstNames.set(first, (firstNames.get(first) ?? 0) + 1);
  }
  const ranked: PlannedCharacter[] = [];
  for (const p of profiles) {
    const canonicalId = p.canonicalId ?? p.id ?? `character:${fold(p.name).replace(/[^\p{L}\p{N}]+/gu, '-')}`;
    const fullProfileAllowed = !strictKnowledge || perspectiveIds.every(pov =>
      input.knowledgeGraph?.canKnowCharacterProfile(pov, canonicalId) ?? pov === canonicalId);
    const identityAllowed = fullProfileAllowed || !strictKnowledge || perspectiveIds.every(pov =>
      input.knowledgeGraph?.canKnowCharacterIdentity(pov, canonicalId, input.recognizedCharacterIds) ??
      (pov === canonicalId || !!input.recognizedCharacterIds?.includes(canonicalId)));
    if (!identityAllowed) continue;
    const names = [p.name, ...(p.aliases ?? [])].filter(name => Boolean(name) && !/^(?:abang|mas)$/iu.test(name.trim())); // Prevents standalone kinship honorifics from being treated as personal-name aliases.
    const roleDescriptors = p.role ? [p.role, ...p.role.toLowerCase().replaceAll(' and ', '|').split(/[,&|]+/u)].map(value => value.trim()).filter(Boolean) : []; // Keeps complete role labels and their natural components as weaker activation cues, never as replacement identities.
    const first = fold(p.name).split(' ')[0];
    let relevance = perspectiveIds.includes(canonicalId) ? 8 : 0; // POV character always receives their own canon.
    for (const h of haystacks) {
      const exact = names.some(name => phraseOccurs(h.text, name));
      const uniqueGiven = !!first && firstNames.get(first) === 1 && phraseOccurs(h.text, first);
      const roleCue = roleDescriptors.some(descriptor => phraseOccurs(h.text, descriptor));
      if (exact || uniqueGiven) relevance += h.weight;
      else if (roleCue) relevance += h.weight * 0.7; // Allows a role-only scene cue such as "CEO" to activate Dan's profile and its canonical-name guidance.
    }
    if (relevance <= 0) continue;
    const identityKnown = !strictKnowledge || perspectiveIds.every(pov =>
      input.knowledgeGraph?.canKnowCharacterIdentity(pov, canonicalId, input.recognizedCharacterIds) ??
      (pov === canonicalId || !!input.recognizedCharacterIds?.includes(canonicalId)));
    const allowField = (field: 'age' | 'role' | 'relationships' | 'facts') => !strictKnowledge || perspectiveIds.every(pov =>
      input.knowledgeGraph?.canKnowCharacterField(pov, canonicalId, field) ?? pov === canonicalId);
    const view: CharacterProfile = fullProfileAllowed ? p : {
      ...p,
      aliases: identityKnown ? p.aliases : [],
      age: allowField('age') ? p.age : undefined,
      role: allowField('role') ? p.role : undefined,
      relationships: allowField('relationships') ? p.relationships : [],
      relationshipFacts: allowField('relationships')
        ? (p.relationshipFacts ?? []).filter(fact => !strictKnowledge || !fact.knownByCharacterIds || perspectiveIds.every(pov => fact.knownByCharacterIds?.includes(pov)))
        : [],
      addressing: allowField('relationships') ? p.addressing : [],
      facts: allowField('facts') ? p.facts : [],
    };
    const hasProfileFields = !!(view.age || view.role || view.relationships?.length || view.relationshipFacts?.length || view.addressing?.length || view.facts?.length);
    const identityOnly = strictKnowledge && !fullProfileAllowed && !hasProfileFields;
    const hasIndonesianAddressCue = /\b(?:abang|mas)\b/iu.test([...haystacks.map(item => item.text), ...(p.aliases ?? []), ...(p.relationships ?? []), ...(p.addressing ?? []), ...(p.facts ?? []), p.description ?? ''].join(' ')); // Activates the Indonesian kinship rule from the current scene even when the profile has no dedicated address field.
    const rendered = identityOnly
      ? [`[Known identity: ${p.name}]`, `Name: ${p.name}`, ...(view.aliases?.length ? [`Aliases: ${view.aliases.join('; ')}`] : [])].join('\n')
      : profileText(view, hasIndonesianAddressCue);
    ranked.push({
      id: canonicalId,
      name: p.name,
      rendered,
      tokens: count(rendered),
      relevance: relevance + (p.priority ?? 0) * 0.01,
      visibility: fullProfileAllowed ? 'full' : identityOnly ? 'identity-only' : 'partial',
    });
  }
  ranked.sort((a, b) => b.relevance - a.relevance || a.name.localeCompare(b.name));
  return ranked.slice(0, Math.max(0, input.maxCharacterProfiles ?? 8));
}

function activeAssets(input: PlanInput, count: (s: string) => number, perspectiveIds: string[], strictKnowledge: boolean): PlannedAsset[] {
  const catalog = input.catalog;
  const recordMap = new Map<string, AssetRecord>();
  for (const a of catalog?.assets ?? []) recordMap.set(a.id, a);
  for (const a of input.knowledgeGraph?.allAssetRecords() ?? []) recordMap.set(a.id, a);
  for (const a of input.assets ?? []) recordMap.set(a.id, a);
  const records = [...recordMap.values()];
  if (!records.length || (strictKnowledge && perspectiveIds.length === 0)) return [];
  const context = input.messages.slice(-(input.characterContextTurns ?? 8)).map(m => m.text);
  const queryText = [input.query, ...context].join('\n');
  const searchCatalog = catalog ? { ...catalog, assets: records } : undefined;
  const rankedFromCatalog = searchCatalog ? searchCatalogBM25F(searchCatalog, [input.query, ...context].join('\n'), { limit: 100 })
    .filter(h => h.kind === 'asset') : [];
  const rankById = new Map(rankedFromCatalog.map(h => [h.id, h.score]));

  const categoryIntent = (s: string) => {
    const out = new Set<string>();
    if (/\b(?:mobil|kendaraan|car|vehicle|alphard|phantom|rolls.royce|motor|bus|armada|fleet|supir|driver)\b/i.test(s)) out.add('vehicle');
    if (/\b(?:ponsel|hp|handphone|phone|iphone|pixel|laptop|gadget|device|workstation|tablet)\b/i.test(s)) out.add('device');
    if (/\b(?:kasur|matras|sprei|bedding|bed|linen|bantal|selimut|pillow|pillows|bolster|guling|duvet|king.koil|aireloom|sleeptight)\b/i.test(s)) out.add('bedding');
    if (/\b(?:sofa|kursi|meja|furniture|furnitur|stroller|lemari)\b/i.test(s)) out.add('furniture');
    if (/\b(?:rumah|mansion|penthouse|villa|townhouse|house|home|property)\b/i.test(s)) out.add('property');
    if (/\b(?:baju|pakaian|jaket|kebaya|clothing|outfit|wardrobe)\b/i.test(s)) out.add('clothing');
    return out;
  };
  const wanted = categoryIntent(queryText);
  const inventoryIntent = /\b(?:inventaris|inventory|barang|aset|milik|punya|koleksi|kendaraan|mobil|car|phone|ponsel|kasur|sprei|bedding|rumah|home|house|alphard|phantom|pixel|iphone|thinkpad|sleeptight|aireloom|king koil|rolls.royce|pillow|pillows|bantal|bolster|guling|duvet|linen)\b/i.test(queryText);
  const activeInQuery = input.catalog ? findActiveCharacters(input.catalog, input.query, [], 20) : [];
  const activeInContext = input.catalog ? findActiveCharacters(input.catalog, '', context, 20) : [];
  const genericOwnerIds = new Set((input.catalog ? findActiveCharacters(input.catalog, input.query, context, 20) : [])
    .map(x => x.character.id));
  for (const id of perspectiveIds) genericOwnerIds.add(id);
  const queryOwnerIds = new Set(activeInQuery.map(x => x.character.id));
  // Resolve pronouns such as "mobil dia" only when the recent context has
  // exactly one plausible named owner. If several characters are active, do
  // not guess which person's inventory was meant.
  const resolvedOwnerIds = queryOwnerIds.size
    ? queryOwnerIds
    : (perspectiveIds.length ? new Set(perspectiveIds) : activeInContext.length === 1 ? new Set([activeInContext[0].character.id]) : new Set<string>());
  const officeIntent = /\b(?:kantor|office|operasional|holding|perusahaan|corporate)\b/i.test(input.query);
  const keratonIntent = /\b(?:keraton|dinas keraton|kasultanan)\b/i.test(input.query);
  const jetquayIntent = /\bjetquay\b|\bhaneda\b/i.test(input.query);
  const rentalIntent = /\b(?:rental|sewa|taksi|taxi|jemputan|golden bird)\b/i.test(input.query);
  const institutionalIntent = keratonIntent || jetquayIntent;
  const explicitScope = officeIntent || institutionalIntent || rentalIntent;
  const requestedModels = ['alphard','phantom','lexus','hilux','hiace','gulfstream','scania','bmw','mercedes','honda','pixel','iphone','thinkpad','samsung galaxy','samsung','aireloom','king koil','sleeptight','informa sleep','toyota','rolls royce','rolls-royce'];
  const requestedModel = requestedModels.filter(term => phraseOccurs(input.query, term));
  // Small inventory items need their own retrieval precision. A query for a
  // pillow should not return every mattress, duvet, and bedding set in a home.
  const detailFilters: [RegExp, RegExp][] = [
    [/\b(?:pillow|pillows|bantal)\b/i, /pillow|bantal/i],
    [/\b(?:bolster|guling)\b/i, /bolster|guling/i],
    [/\b(?:duvet|comforter|selimut)\b/i, /duvet|comforter|selimut/i],
    [/\b(?:sprei|bedsheet|bed sheet|linen)\b/i, /sprei|bedsheet|bed sheet|linen|bedding set/i],
    [/\b(?:pillowcase|pillow case|sarung bantal)\b/i, /pillowcase|pillow case|sarung bantal/i],
    [/\b(?:mattress|kasur|matras)\b/i, /bed|kasur|matras|mattress/i],
    [/\b(?:divan|bed frame|headboard|rangka tempat tidur)\b/i, /divan|bed frame|headboard|rangka tempat tidur/i],
  ];
  const requestedDetail = detailFilters.find(([queryPattern]) => queryPattern.test(input.query))?.[1];
  // A named room/home narrows household inventory to that physical location.
  // This prevents e.g. the VVIP guest-room bed, Dhanendra's bed, and the master
  // suite bed from being treated as interchangeable just because all are beds.
  const locationAliases: [RegExp, RegExp][] = [
    [/\b(?:casa de luna|royal ocean residences|master penthouse pik 2)\b/i, /casa de luna|royal ocean residences|master penthouse pik 2/i],
    [/\b(?:sovereign sanctuary|narendra tower lt\.?\s*64|giri manik)\b/i, /sovereign sanctuary|narendra tower.*lt\.?\s*64|giri manik/i],
    [/\b(?:rumah limasan|limasan ponjong)\b/i, /rumah limasan|limasan ponjong/i],
    [/\b(?:the legacy|bus vvip)\b/i, /the legacy|bus vvip/i],
    [/\b(?:dhanendra room|kamar dhanendra|kamar abang dhanendra)\b/i, /dhanendra room|kamar dhanendra|abang dhanendra/i],
    [/\b(?:arkan.*rini room|kamar arkan|kamar arkan & sus rini)\b/i, /arkan.*rini room|kamar arkan|arkan.*sus rini/i],
    [/\b(?:v vip guest room|vip guest room|kamar tamu)\b/i, /v?vip guest room|kamar tamu/i],
    [/\b(?:siti service room|kamar siti|area servis)\b/i, /siti service room|kamar siti|area servis/i],
    [/\b(?:mansion menteng|kediaman menteng)\b/i, /mansion menteng|kediaman menteng/i],
    [/\b(?:mess narendra|dormitori pegawai|lg1.?lg3)\b/i, /mess narendra|dormitori pegawai|lg1.?lg3/i],
  ];
  const requestedLocations = locationAliases.filter(([queryPattern]) => queryPattern.test(input.query)).map(([, locationPattern]) => locationPattern);
  const scopeOkay = (a: AssetRecord) => {
    if (officeIntent) return a.scope === 'corporate-fleet';
    // Different institutions may both own official fleets. Do not equate
    // every institutional vehicle with the Keraton or with JetQuay.
    if (keratonIntent) return a.ownerId === 'organization:kasultanan-ngayogyakarta';
    if (jetquayIntent) return !!a.ownerId && a.ownerId.startsWith('organization:jetquay-');
    if (rentalIntent) return a.scope === 'rental';
    return true;
  };
  const ownerOkay = (a: AssetRecord) => {
    // An NPC may know an asset exists without knowing who owns it. A separate
    // ownership fact is required before rendering the owner relation.
    if (strictKnowledge && perspectiveIds.length && perspectiveIds.every(pov => input.knowledgeGraph?.canKnowAsset(pov, a) ?? false)) return true;
    // Explicit scope words (office, Keraton, rental, JetQuay) are a stronger
    // disambiguator than the character mentioned in the same sentence.
    if (explicitScope) return true;
    if (!resolvedOwnerIds.size || !inventoryIntent) return true;
    if (a.ownerId && resolvedOwnerIds.has(a.ownerId)) return true;
    // A named household member can retrieve shared home assets, but not another
    // person's independent car, phone, or unrelated corporate vehicle.
    const sharedHome = a.ownerId === 'household:dhanu-nadia' &&
      (resolvedOwnerIds.has('character:nadia-sutanto') || resolvedOwnerIds.has('character:dr-dhanu-narendra')) &&
      (a.category === 'bedding' || a.category === 'furniture' || a.category === 'property');
    return sharedHome;
  };
  const results: PlannedAsset[] = [];
  for (const a of records) {
    const isVisibleOnly = strictKnowledge && perspectiveIds.length > 0 && input.visibleAssetIds?.includes(a.id) === true &&
      !perspectiveIds.every(pov => input.knowledgeGraph?.canKnowAsset(pov, a) ?? a.ownerId === pov);
    if (strictKnowledge && perspectiveIds.length && !perspectiveIds.every(pov =>
      (input.knowledgeGraph?.canKnowAsset(pov, a) ?? a.ownerId === pov) || input.visibleAssetIds?.includes(a.id))) continue;
    if (explicitScope && !scopeOkay(a)) continue;
    // When the query names a concrete make/model, same-category items from the
    // same organisation are not substitutes (Alphard != HiAce or fleet truck).
    if (requestedModel.length && !requestedModel.some(term => phraseOccurs(a.name, term))) continue;
    if (requestedDetail && !requestedDetail.test(a.name)) continue;
    if (requestedLocations.length && (!a.locationName || !requestedLocations.every(locationPattern => locationPattern.test(a.locationName!)))) continue;
    if (!ownerOkay(a) && !isVisibleOnly) continue;
    const exactScore = rankById.get(a.id) ?? 0;
    const ownerActive = !!a.ownerId && genericOwnerIds.has(a.ownerId);
    const directName = phraseOccurs(queryText, a.name) || wordsOverlap(queryText, a.name) >= 0.45;
    const categoryMatch = wanted.has(a.category);
    const scopeMatch = (a.scope === 'corporate-fleet' && /\b(?:kantor|office|operasional|holding|perusahaan|corporate)\b/i.test(queryText))
      || (a.scope === 'institutional-fleet' && /\b(?:keraton|dinas|kasultanan)\b/i.test(queryText))
      || (a.scope === 'rental' && /\b(?:rental|sewa|taksi|taxi|jemputan)\b/i.test(queryText));
    let relevance = exactScore + (directName ? 3 : 0) + (scopeMatch ? 2.5 : 0) + (ownerActive && inventoryIntent ? 1.0 : 0) + (categoryMatch && inventoryIntent ? 0.8 : 0);
    if (wanted.size && !categoryMatch && !directName && !scopeMatch) relevance = 0;
    if (!wanted.size && !inventoryIntent && !directName) relevance = 0;
    if (relevance < 0.35) continue;
    let rendered: string;
    let visibleOwner = a.ownerName;
    let visibleScope = a.scope;
    if (strictKnowledge && perspectiveIds.length) {
      const ownershipKnown = perspectiveIds.every(pov => input.knowledgeGraph?.canKnowAssetOwnership(pov, a) ?? a.ownerId === pov);
      const locationKnown = perspectiveIds.every(pov => input.knowledgeGraph?.canKnowAssetLocation(pov, a));
      if (isVisibleOnly) {
        visibleOwner = undefined;
        visibleScope = 'unknown';
        rendered = [`[Observed asset: ${a.name}]`, `Category: ${a.category}`].join('\n');
      } else {
        const safe = { ...a, ownerName: ownershipKnown ? a.ownerName : undefined, ownerId: ownershipKnown ? a.ownerId : undefined, ownerKind: ownershipKnown ? a.ownerKind : 'unknown' as const, scope: ownershipKnown ? a.scope : 'unknown' as const, locationName: locationKnown ? a.locationName : undefined, operators: ownershipKnown ? a.operators : [], evidence: [] };
        rendered = renderAssetRecord(safe);
        if (!ownershipKnown) { visibleOwner = undefined; visibleScope = 'unknown'; }
      }
    } else {
      rendered = renderAssetRecord(a);
    }
    results.push({ id: a.id, name: a.name, rendered, tokens: count(rendered), relevance, ownerId: visibleOwner ? a.ownerId : undefined, ownerName: visibleOwner, scope: visibleScope });
  }
  // Asset identities are already scoped by owner/location. Only exact stable
  // IDs are deduplicated, never by model name (e.g. Alphard != all Alphards).
  const seen = new Set<string>();
  return results.sort((a,b)=>b.relevance-a.relevance || a.name.localeCompare(b.name))
    .filter(a => !seen.has(a.id) && !!seen.add(a.id))
    .slice(0, Math.max(0, input.maxAssets ?? 12));
}

function wordsOverlap(a: string, b: string): number {
  const aa = new Set(fold(a).split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1));
  const bb = [...new Set(fold(b).split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1))];
  if (!aa.size || !bb.length) return 0;
  return bb.filter(x => aa.has(x)).length / bb.length;
}

interface FilteredHistory {
  messages: ChatMessage[];
  /** IDs of source chunks fully represented by each filtered message. */
  sourceIdsByMessage: Set<string>[];
  blocked: number;
  total: number;
}

function metadataAllowsPerspective(
  metadata: ChunkKnowledgeMetadata | undefined,
  perspectiveIds: string[],
  graph: RoleplayKnowledgeGraph | undefined,
): boolean {
  if (!metadata || metadata.visibility === 'narrator-only' || perspectiveIds.length === 0) return false;
  if (graph) return graph.canAccessChunkForAll(perspectiveIds, { knowledge: metadata });
  // With no graph, only explicit per-character chunk grants can authorize a
  // fact-scoped chunk. A broad public event label cannot reveal its factIds.
  if (metadata.factIds?.length) return perspectiveIds.every(id =>
    metadata.knownBy?.includes(id) || metadata.witnessedBy?.includes(id) || metadata.toldTo?.includes(id),
  );
  if (metadata.visibility === 'public') return true;
  return perspectiveIds.every(id =>
    metadata.knownBy?.includes(id) ||
    metadata.witnessedBy?.includes(id) ||
    metadata.toldTo?.includes(id),
  );
}

/**
 * Fail-closed filtering for conversation history. A message is not globally
 * visible merely because it appears in the transcript. Mixed-audience AI
 * replies must be supplied as separately tagged segments.
 */
function filterHistoryForPerspective(
  messages: ChatMessage[],
  perspectiveIds: string[],
  strict: boolean,
  graph?: RoleplayKnowledgeGraph,
): FilteredHistory {
  if (!strict) {
    return {
      messages: messages.map(m => ({ ...m })),
      sourceIdsByMessage: messages.map(m => new Set(m.id ? [m.id] : [])),
      blocked: 0,
      total: messages.length,
    };
  }

  const visible: ChatMessage[] = [];
  const sourceIdsByMessage: Set<string>[] = [];
  let blocked = 0;
  for (const message of messages) {
    if (message.segments?.length) {
      const kept = message.segments.filter(segment =>
        metadataAllowsPerspective(segment.knowledge ?? message.knowledge, perspectiveIds, graph),
      );
      if (!kept.length) {
        blocked++;
        continue;
      }
      const allKept = kept.length === message.segments.length;
      const sourceIds = new Set<string>();
      for (const segment of kept) if (segment.id) sourceIds.add(segment.id);
      if (allKept && message.id) sourceIds.add(message.id);
      visible.push({
        ...message,
        text: kept.map(segment => segment.text).join('\n'),
        // Retain only the allowed segments; never return hidden text in the object.
        segments: kept.map(segment => ({ ...segment })),
      });
      sourceIdsByMessage.push(sourceIds);
      if (!allKept) blocked++;
      continue;
    }

    if (!metadataAllowsPerspective(message.knowledge, perspectiveIds, graph)) {
      blocked++;
      continue;
    }
    visible.push({ ...message });
    sourceIdsByMessage.push(new Set(message.id ? [message.id] : []));
  }
  return { messages: visible, sourceIdsByMessage, blocked, total: messages.length };
}

export function planContext(engine: LorebookSearch, input: PlanInput): PlanResult {
  const count = input.countTokens ?? estimateTokens;
  const tokenCountEstimated = input.countTokens === undefined;
  const lang = input.lang ?? 'id';
  const spill = input.spillover !== false;
  const overhead = Math.max(0, input.messageOverhead ?? 4);
  const share = Math.min(1, Math.max(0, Number.isFinite(input.loreShare) ? input.loreShare : 0));

  const maxContext = Math.max(0, Number.isFinite(input.maxContextTokens) ? input.maxContextTokens : 0);
  const maxOutput = Math.max(0, Number.isFinite(input.maxOutputTokens) ? input.maxOutputTokens : 0);
  const fixed = Math.max(0, Number.isFinite(input.fixedTokens ?? 0) ? (input.fixedTokens ?? 0) : 0);
  const perspectiveIds = [...new Set([input.perspectiveCharacterId, ...(input.speakerCharacterIds ?? [])].filter((x): x is string => !!x))];
  const strictKnowledge = input.knowledgeIsolation === 'strict' || (input.knowledgeIsolation === undefined && perspectiveIds.length > 0);
  const knowledgeMode: 'off' | 'strict' = strictKnowledge ? 'strict' : 'off';
  const historyVisibility = filterHistoryForPerspective(input.messages, perspectiveIds, strictKnowledge, input.knowledgeGraph);
  const planningMessages = historyVisibility.messages;
  const planningInput: PlanInput = {
    ...input,
    messages: planningMessages,
    catalog: augmentCatalogFromKnowledgeGraph(input.catalog, input.knowledgeGraph),
  };
  const inputAnalysis = parseRoleplayInput(input.query);
  const queryTokens = count(input.query) + overhead;
  const usable = Math.max(0, maxContext - maxOutput - fixed - queryTokens);
  const loreBudget0 = Math.floor(usable * share);
  const histBudget0 = usable - loreBudget0;

  // ---- history: pack only the visible, provenance-approved message suffix --
  const unfilteredRolePool = input.historyRoles ? input.messages.filter((m) => input.historyRoles!.includes(m.role)) : input.messages;
  const poolEntries = planningMessages
    .map((message, index) => ({ message, sourceIds: historyVisibility.sourceIdsByMessage[index] ?? new Set<string>() }))
    .filter(entry => !input.historyRoles || input.historyRoles.includes(entry.message.role));
  const pool = poolEntries.map(entry => entry.message);
  const poolSourceIds = poolEntries.map(entry => entry.sourceIds);
  const mt = pool.map((m) => count(m.text) + overhead);
  const packHistory = (budget: number) => {
    let used = 0;
    let start = pool.length;
    for (let i = pool.length - 1; i >= 0; i--) {
      if (used + mt[i] > budget) break;
      used += mt[i];
      start = i;
    }
    let partial: ChatMessage | null = null;
    if (start === pool.length && pool.length && input.truncateNewest !== false && budget > overhead + 20) {
      // Find the longest suffix that the supplied tokenizer says will fit.
      const source = pool[pool.length - 1];
      const chars = Array.from(source.text);
      let lo = 0;
      let hi = chars.length;
      let best = 0;
      while (lo <= hi) {
        const keep = (lo + hi) >>> 1;
        const candidate = chars.slice(chars.length - keep).join('');
        if (count(candidate) + overhead <= budget) {
          best = keep;
          lo = keep + 1;
        } else {
          hi = keep - 1;
        }
      }
      if (best > 0) {
        partial = { ...source, text: chars.slice(chars.length - best).join('') };
        used = count(partial.text) + overhead;
      }
    }
    return { start, used, partial };
  };

  let histCap = histBudget0;
  let loreCap = loreBudget0;
  let spilledToLore = 0;
  let spilledToHistory = 0;

  let h = packHistory(histCap);
  if (spill && h.start === 0 && !h.partial && h.used < histCap) {
    spilledToLore = histCap - h.used;
    loreCap += spilledToLore;
    histCap = h.used;
  }

  // ---- entity-first context stage ------------------------------------------
  // Resolve active character canon and owner-scoped inventory BEFORE searching
  // historical events. Event memories are selected afterwards and rendered
  // only after these stable identity facts in the final context block.
  // Canonical character facts are selected first, before historical events.
  const candidateProfiles = activeProfiles(planningInput, count, perspectiveIds, strictKnowledge);
  const characterRatio = Math.min(1, Math.max(0, input.characterReserveRatio ?? 0.18));
  const characterCap = Math.min(
    loreCap,
    Math.max(0, input.characterBudgetTokens ?? Math.floor(loreCap * characterRatio)),
  );
  const characters: PlannedCharacter[] = [];
  let characterUsed = 0;
  for (const p of candidateProfiles) {
    const cost = p.tokens + overhead;
    if (characterUsed + cost <= characterCap) {
      characters.push(p);
      characterUsed += cost;
    }
  }
  const candidateAssets = activeAssets(planningInput, count, perspectiveIds, strictKnowledge);
  const assetRatio = Math.min(1, Math.max(0, input.assetReserveRatio ?? 0.12));
  const assetCap = Math.min(Math.max(0, loreCap - characterUsed), Math.max(0, input.assetBudgetTokens ?? Math.floor(loreCap * assetRatio)));
  const assets: PlannedAsset[] = [];
  let assetUsed = 0;
  for (const a of candidateAssets) {
    const cost = a.tokens + overhead;
    if (assetUsed + cost <= assetCap) { assets.push(a); assetUsed += cost; }
  }

  // ---- retrieval ------------------------------------------------------------
  let info: SearchInfo | null = null;
  const minChunk = 40;
  const wantLimit = Math.min(2500, Math.ceil((loreCap + (spill ? histCap : 0)) / 70) + 60);
  const wantPool = Math.min(engine.size, Math.max(300, Math.ceil(wantLimit * 1.2)));
  const blockedMemoryIds = new Set<string>();
  const userCandidateFilter = input.search?.candidateFilter;
  const candidateFilter = (chunk: import('./lorebookSearch').Chunk): boolean => {
    if (userCandidateFilter && !userCandidateFilter(chunk)) return false;
    if (chunk.kind?.startsWith('memory:')) { // Applies the v3.7 memory lifecycle gate when the memory engine shares this search index.
      const reviewStatus = chunk.kind.split(':')[2]; // Reads the review status encoded by memoryRecordToChunk() without changing the source memory text.
      if (reviewStatus !== 'accepted') { blockedMemoryIds.add(chunk.id); return false; } // Keeps candidate, disputed, rejected, and archived chat memories out of normal roleplay prompts.
    } // Ends the default accepted-memory-only policy for context planning.
    if (!strictKnowledge) return true;
    if (perspectiveIds.length === 0) { blockedMemoryIds.add(chunk.id); return false; }
    const metadata = chunk.knowledge;
    const allowed = input.knowledgeGraph
      ? input.knowledgeGraph.canAccessChunkForAll(perspectiveIds, chunk)
      : metadata?.factIds?.length
        ? perspectiveIds.every(id => metadata.knownBy?.includes(id) || metadata.witnessedBy?.includes(id) || metadata.toldTo?.includes(id))
        : perspectiveIds.every(id => metadata?.visibility === 'public' || metadata?.knownBy?.includes(id) || metadata?.witnessedBy?.includes(id) || metadata?.toldTo?.includes(id));
    if (!allowed) blockedMemoryIds.add(chunk.id);
    return allowed;
  };
  const retrieval = loreCap > minChunk
    ? searchRoleplayHybrid(engine, planningInput.catalog, input.query, {
        ...(input.search ?? {}),
        context: planningMessages,
        vector: input.vector,
        scene: input.scene,
        limit: wantLimit,
        pool: wantPool,
        graph: input.knowledgeGraph,
        queryViews: inputAnalysis.queryViews,
        rankerModel: input.rankerModel, // Passes the app's already-loaded model into the retrieval reranker.
        rankerMode: input.rankerMode ?? (input.rankerModel ? 'lambdamart' : 'heuristic'), // Selects LambdaMART only when a model exists; otherwise uses the working heuristic baseline.
        rankerWeights: input.rankerWeights, // Applies optional baseline tuning without changing the first-stage retrieval weights.
        candidateFilter,
        debug: (i) => {
          info = i;
          input.search?.debug?.(i);
        },
      })
    : { hits: [], entities: [], graph: [], debug: { bm25fHits: [], graphHits: [], retrievalStreams: [], fusedCandidates: 0, expandedQueries: [], rankingMode: input.rankerMode ?? (input.rankerModel ? 'lambdamart' : 'heuristic'), trainedModelUsed: false } }; // Returns an empty, fully typed retrieval result when the lore budget is too small to search.
  const hits = retrieval.hits;
  const scene: Stamp | null = (info as SearchInfo | null)?.scene ?? input.scene ?? null;
  const nowT = (info as SearchInfo | null)?.nowT ?? null;

  // Include a partially retained newest message when excluding redundant summaries.
  const sourcesIn = (start: number, partial: ChatMessage | null) => {
    const ids = new Set<string>();
    for (let i = start; i < pool.length; i++) {
      for (const sourceId of poolSourceIds[i] ?? []) ids.add(sourceId);
    }
    // A truncated newest whole-message source still counts as represented.
    // For partially visible segmented messages, only visible segment IDs were
    // retained above, so their parent summary is not silently suppressed.
    if (partial?.id && poolSourceIds[pool.length - 1]?.has(partial.id)) ids.add(partial.id);
    return ids;
  };


  interface Pick {
    id: string;
    text: string;
    tokens: number;
    score: number;
    stamp?: Stamp;
    label: string;
    rendered: string;
    rank: number;
    source?: string;
  }
  const picks: Pick[] = [];
  const annotate = input.annotate !== false;
  const considered = hits.length;

  const makeLabel = (stamp: Stamp | undefined): string => {
    if (!annotate || !stamp) return '';
    const parts: string[] = [];
    if (nowT !== null && stamp.t !== null) parts.push(relLabel(nowT - stamp.t, lang));
    if (scene && scene.venue && stamp.venue) {
      const sim = placeSim(stamp, scene);
      if (sim >= 0.8) parts.push(lang === 'id' ? 'lokasi sama' : 'same place');
      else if (stamp.place.length && sim < 0.3) parts.push(lang === 'id' ? 'lokasi lain' : 'other place');
    }
    return parts.length ? `[${parts.join(' • ')}]` : '';
  };

  const intro = input.loreIntro ?? (lang === 'id' ? INTRO_ID : INTRO_EN);
  const knowledgePolicy = strictKnowledge && perspectiveIds.length
    ? (lang === 'id'
      ? `[BATAS PENGETAHUAN KARAKTER - WAJIB] Perspektif pengetahuan: ${perspectiveIds.join(', ')}. Informasi hanya diketahui karakter tersebut jika ia menyaksikan langsung, diberi tahu secara eksplisit, membacanya, atau informasi itu ditandai publik. Disebut dalam lorebook atau menjadi peserta kejadian tidak otomatis berarti mengetahui kejadian/percakapan privat. Jangan membuat NPC lain mengetahui memori ini. Informasi yang tidak tersedia harus diperlakukan sebagai tidak diketahui.`
      : `[CHARACTER KNOWLEDGE BOUNDARY - REQUIRED] Knowledge perspective: ${perspectiveIds.join(', ')}. A character knows information only if they directly witnessed it, were explicitly told, read it, or it is marked public. Being mentioned in a lorebook or listed as an event participant does not automatically mean they know the event or private conversation. Do not transfer one NPC's knowledge to another. Treat unavailable information as unknown.`)
    : '';
  let introBlock = knowledgePolicy ? `${intro}\n\n${knowledgePolicy}` : intro;
  const shortKnowledgePolicy = lang === 'id'
    ? '[BATAS NPC] NPC hanya tahu hal yang disaksikan, diberitahukan, dibaca, atau publik. Selain itu: tidak diketahui.'
    : '[NPC KNOWLEDGE] NPCs know only what they witnessed, were told, read, or what is public. Otherwise: unknown.';
  if (count(introBlock) + overhead > loreCap && strictKnowledge) introBlock = shortKnowledgePolicy;
  if (count(introBlock) + overhead > loreCap) introBlock = '';
  const introTok = introBlock ? count(introBlock) + overhead : 0;
  const buildLoreText = (memoryPicks: Pick[], charPicks: PlannedCharacter[], assetPicks: PlannedAsset[]) => {
    const sections: string[] = introBlock ? [introBlock] : [];
    if (charPicks.length) {
      sections.push((lang === 'id' ? 'Profil karakter kanonis:' : 'Canonical character profiles:') + '\n' + charPicks.map((p) => p.rendered).join('\n\n'));
    }
    if (assetPicks.length) {
      sections.push((lang === 'id' ? 'Inventaris dan kepemilikan terverifikasi:' : 'Verified inventory and ownership:') + '\n' + assetPicks.map((p) => p.rendered).join('\n\n'));
    }
    if (memoryPicks.length) sections.push(memoryPicks.map((p) => p.rendered).join('\n\n'));
    return sections.join('\n\n');
  };

  const packLore = (budget: number, excluded: Set<string>) => {
    picks.length = 0;
    let used = 0;
    let exhausted = true;
    const floor = hits.length ? hits[0].score * (input.minRelativeScore ?? 0) : 0;
    for (let r = 0; r < hits.length; r++) {
      const hit = hits[r];
      if (hit.score < floor) break;
      const ch = engine.getChunk(hit.id);
      if (!ch) continue;
      if (ch.source && excluded.has(ch.source)) continue;
      const stamp = engine.stampsOf(hit.id)[0];
      const label = makeLabel(stamp);
      const rendered = label ? `${label}\n${ch.text}` : ch.text;
      const tk = count(rendered) + overhead;
      if (used + tk > budget) {
        if (budget - used < minChunk) {
          exhausted = false;
          break;
        }
        continue;
      }
      used += tk;
      picks.push({ id: hit.id, text: ch.text, tokens: tk, score: hit.score, stamp, label, rendered, rank: r, source: ch.source });
    }
    return { used, exhausted };
  };

  let eventCap = Math.max(0, loreCap - introTok - characterUsed - assetUsed);
  let lp = packLore(eventCap, sourcesIn(h.start, h.partial));

  if (spill && lp.exhausted && eventCap - lp.used > minChunk && h.start > 0) {
    // Give genuinely unused lore space to older history, then re-run deduplication.
    const extra = eventCap - lp.used;
    const before = h.used;
    h = packHistory(histCap + extra);
    spilledToHistory = Math.max(0, h.used - before);
    histCap += extra;
    lp = packLore(eventCap, sourcesIn(h.start, h.partial));
  }

  const orderMemories = (items: Pick[]) => {
    const ordered = items.slice();
    if ((input.loreOrder ?? 'chronological') === 'chronological') {
      ordered.sort((a, b) => {
        const ta = a.stamp?.t ?? null;
        const tb = b.stamp?.t ?? null;
        if (ta === null && tb === null) return b.rank - a.rank;
        if (ta === null) return -1;
        if (tb === null) return 1;
        return ta - tb || b.rank - a.rank;
      });
    } else {
      ordered.sort((a, b) => b.rank - a.rank);
    }
    return ordered;
  };

  let ordered = orderMemories(picks);
  let loreText = buildLoreText(ordered, characters, assets);
  // Enforce the budget against the final rendered block, not the sum of pieces.
  while (loreText && count(loreText) + overhead > loreCap && ordered.length) {
    let worst = 0;
    for (let i = 1; i < ordered.length; i++) if (ordered[i].score < ordered[worst].score) worst = i;
    ordered.splice(worst, 1);
    loreText = buildLoreText(ordered, characters, assets);
  }
  while (loreText && count(loreText) + overhead > loreCap && assets.length) {
    assets.sort((a, b) => a.relevance - b.relevance);
    assets.shift();
    loreText = buildLoreText(ordered, characters, assets);
  }
  while (loreText && count(loreText) + overhead > loreCap && characters.length) {
    characters.sort((a, b) => a.relevance - b.relevance);
    characters.shift();
    loreText = buildLoreText(ordered, characters, assets);
  }

  const memories: PlannedMemory[] = ordered.map((p) => ({
    id: p.id,
    text: p.text,
    rendered: p.rendered,
    tokens: p.tokens,
    score: p.score,
    stamp: p.stamp,
    label: p.label,
  }));
  // Prompt-facing history contains only the already-filtered text. Keep the
  // original segment/provenance objects in the app's canonical transcript,
  // never serialize them as hidden prompt payload alongside this safe view.
  const toPromptMessage = (m: ChatMessage): ChatMessage => ({ id: m.id, role: m.role, text: m.text });
  const history: ChatMessage[] = pool.slice(h.start).map(toPromptMessage);
  if (h.partial) {
    const safePartial = toPromptMessage(h.partial);
    if (history.length) history[history.length - 1] = safePartial;
    else history.push(safePartial);
  }

  const loreUsed = loreText ? count(loreText) + overhead : 0;
  const historyUsed = h.used;
  return {
    history,
    memories,
    characters,
    assets,
    loreText,
    scene,
    budget: {
      maxContextTokens: maxContext,
      maxOutputTokens: maxOutput,
      fixedTokens: fixed,
      queryTokens,
      usable,
      loreShare: share,
      loreBudget: loreBudget0,
      historyBudget: histBudget0,
      loreUsed,
      historyUsed,
      spilledToLore,
      spilledToHistory,
      unused: Math.max(0, usable - loreUsed - historyUsed),
      messagesIncluded: history.length,
      messagesTotal: unfilteredRolePool.length,
      memoriesIncluded: memories.length,
      memoriesConsidered: considered,
      charactersIncluded: characters.length,
      assetsIncluded: assets.length,
      tokenCountEstimated,
    },
    search: info,
    inputAnalysis,
    ranking: input.captureRankingDiagnostics ? { // Exposes diagnostics only when the host app explicitly asks to collect training/evaluation data.
      mode: retrieval.debug.rankingMode, // Records whether this turn used the heuristic, original RRF, or a trained LambdaMART model.
      trainedModelUsed: retrieval.debug.trainedModelUsed, // Prevents offline datasets from mislabelling heuristic scores as learned-model output.
      candidates: (hits as RankedSearchHit[]).map(hit => ({ id: hit.id, score: hit.score, features: hit.ranking.features })), // Returns IDs and numeric features only; private lore text is not duplicated into diagnostics.
    } : undefined, // Omits ranking diagnostics by default to keep ordinary prompt results small.
    knowledge: {
      mode: knowledgeMode,
      perspectiveCharacterIds: perspectiveIds,
      blockedMemories: blockedMemoryIds.size,
      blockedHistoryMessages: historyVisibility.blocked,
      ...(!strictKnowledge ? { warning: 'Knowledge isolation is OFF because no perspectiveCharacterId or speakerCharacterIds was supplied. Pass the active NPC POV to prevent knowledge leakage.' } : {}),
      ...(strictKnowledge && perspectiveIds.length === 0 ? { warning: 'Strict knowledge isolation was requested without a perspectiveCharacterId or speakerCharacterIds. No history, character profiles, assets, or memories were exposed.' } : {}),
      ...(strictKnowledge && perspectiveIds.length > 0 && !input.knowledgeGraph ? { warning: 'No knowledge graph supplied; only explicit per-chunk knownBy/witnessedBy/toldTo/public metadata is trusted.' } : {}),
      ...(strictKnowledge && !loreText.includes('[BATAS') && !loreText.includes('[CHARACTER KNOWLEDGE') && introBlock === '' ? { warning: 'The lore budget was too small to fit even the short knowledge-boundary instruction.' } : {}),
    },
  };
}
