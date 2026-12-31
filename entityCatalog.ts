/**
 * entityCatalog.ts
 * ---------------------------------------------------------------------------
 * Deterministic, local character + inventory catalogue for roleplay lorebooks.
 *
 * The key rule is that an item is NOT identified by make/model alone. Its
 * identity also carries owner, organisation/fleet scope, location, and evidence
 * provenance. Therefore a private Nadia Phantom, a corporate Alphard, a Keraton
 * Alphard, and a rental/taxi Alphard remain separate assets.
 *
 * This is a lightweight parser, not an LLM. It deliberately leaves ambiguous
 * ownership unresolved instead of guessing. Applications can enrich records
 * with manually curated facts through mergeCatalog().
 */

export type AssetCategory =
  | 'vehicle' | 'device' | 'bedding' | 'furniture' | 'clothing'
  | 'accessory' | 'property' | 'medical' | 'other';
export type AssetScope =
  | 'personal' | 'household' | 'corporate-fleet' | 'institutional-fleet'
  | 'rental' | 'project-equipment' | 'bulk-procurement' | 'unknown';
export type OwnerKind = 'character' | 'organization' | 'household' | 'location' | 'unknown';

/** Explicit relationship fact between two canonical character identities. */
export interface CharacterRelationshipFact {
  relatedCharacterId: string;
  relatedCharacterName: string;
  /** Relationship from the owning profile's perspective, e.g. "biological mother". */
  relationship: string;
  /** Distinguishes biological parentage from caregiving or household roles. */
  biological?: boolean;
  /** Explicit non-biological legal/social parent status; never inferred from co-residence. */
  parentStatus?: 'adoptive' | 'legal-guardian';
  /** True when the characters currently share a household; this does not imply parentage. */
  coResident?: boolean;
  /** If present, only these character perspectives know this relationship fact. */
  knownByCharacterIds?: string[];
  /** Optional context such as "Arkan has been told and understands this". */
  details?: string;
}

export interface CharacterRecord {
  id: string;
  name: string;
  aliases: string[];
  age?: string;
  role?: string;
  relationships: string[];
  /** Structured, identity-linked family/household relationships with optional NPC knowledge boundaries. */
  relationshipFacts?: CharacterRelationshipFact[];
  /** Optional speaker-specific forms of address, kept separate from aliases and personal names. */
  addressing?: string[];
  facts: string[];
  source: string;
  confidence: number;
}

export interface AssetRecord {
  /** Stable identity key includes owner/scope/location, not just product name. */
  id: string;
  name: string;
  normalizedName: string;
  category: AssetCategory;
  ownerId?: string;
  ownerName?: string;
  ownerKind: OwnerKind;
  scope: AssetScope;
  locationId?: string;
  locationName?: string;
  operators: string[];
  quantity?: number;
  descriptors: string[];
  evidence: string[];
  sourceSection: string;
  confidence: number;
}

export interface LorebookCatalog {
  characters: CharacterRecord[];
  assets: AssetRecord[];
  /** Parser warnings are surfaced; they are not silently converted to facts. */
  warnings: string[];
  stats: { characters: number; assets: number; bytes: number; lines: number };
}

export interface CatalogHit {
  kind: 'character' | 'asset';
  id: string;
  name: string;
  score: number;
  reason: string[];
}

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const slug = (s: string) => fold(s).replace(/\s+/g, '-').slice(0, 100) || 'unknown';
const unique = (xs: string[]) => [...new Set(xs.map(x => x.trim()).filter(Boolean))];
const ID_STOP = new Set(['dan','yang','atau','dari','untuk','milik','dengan','di','ke','the','of','a','an','and','or','for','by','her','his','their']);
const words = (s: string) => fold(s).split(/\s+/).filter(x => x.length > 1 && !ID_STOP.has(x));

function lineBlocks(section: string): { heading: string; body: string; line: number }[] {
  const lines = section.split('\n');
  const heads: { index: number; heading: string; line: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    // Only column-zero bullets begin a new canonical record. Indented bullets
    // are attributes/inventory details, not new characters.
    const m = /^\*\s+(.+?)\s*$/.exec(lines[i]);
    if (m) heads.push({ index: i, heading: m[1], line: i + 1 });
  }
  return heads.map((h, i) => ({
    heading: h.heading,
    body: lines.slice(h.index + 1, heads[i + 1]?.index ?? lines.length).join('\n'),
    line: h.line,
  }));
}

function sectionBetween(text: string, startPattern: RegExp, endPattern: RegExp): string {
  const start = text.search(startPattern);
  if (start < 0) return '';
  const rest = text.slice(start);
  const end = rest.slice(1).search(endPattern);
  return end < 0 ? rest : rest.slice(0, end + 1);
}

function cleanPersonHeading(raw: string): { name: string; aliases: string[] } {
  let head = raw.trim().replace(/^[-*\s]+/, '').replace(/\s*:+$/, '').trim();
  // Inline bio begins after a colon in entries such as "Siti: Gadis 18 tahun...".
  head = head.split(/:\s+(?=[A-Z])/)[0].trim();
  const parens = [...head.matchAll(/\(([^()]*)\)/g)].map(m => m[1].trim());
  let name = head.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const aliases: string[] = [];
  for (const p of parens) {
    if (!p || /^(user|london,? uk|boston|berlin|hi[h]|jakarta|medan)$/i.test(p)) continue;
    if (/\b(?:sp\.|mph|ph\.d|b\.s\.|m\.s\.|a\.md|sh|mh|st\.)\b/i.test(p)) continue;
    if (p.length <= 70 && /[A-Za-zÀ-ÿ]/.test(p)) aliases.push(...p.split(/\s*\/\s*/).filter(x => x.length <= 45));
  }
  // Credentials are not part of a display name.
  name = name.replace(/,\s*(?:Sp\.[A-Z]+|MPH|SH|MH|Ph\.D\.|B\.S\.|M\.S\.|ST\.)\b.*$/i, '').trim();
  return { name, aliases: unique(aliases).filter(a => fold(a) !== fold(name)) };
}

function looksLikePerson(heading: string, body: string): boolean {
  // These are section/topic labels, not people. The broad profile body may
  // mention a profession, so the heading must pass a plausibility check too.
  if (/^(?:dinamika hubungan|instagram profil|rechecked npc source|direktori tambahan|source \d|[a-e]\]|kuliner|makanan|minuman|kendaraan operasional|perangkat &|pusaka,|perhiasan,|kasur &|perawatan medis)/i.test(heading.trim())) return false;
  const s = `${heading}\n${body}`;
  if (/\b(?:ceo|cfo|coo|cto|clo|direktur|dokter|perawat|pengemudi|supir|guru|teman|putri|putra|anak kandung|anak biologis|anak angkat|ibu angkat|ayah angkat|wali hukum|wali sah|biological child|biological son|biological daughter|real mother|real father|mother|father|cousin|istri|suami|ayah|ibunda|ibu|sepupu|kakak|adik|usia|mahasiswa|mahasiswi|founder|chairman|manager|managing partner|head of|partner|operator|mandor|kasir|wali kelas|sekretaris|psikolog|insinyur|chief|sultan|monarch|bapak|tante|oma|om |housekeeper|pengasuh|personal assistant|pengacara|petani|pedagang|bidan|residen|kasir|pemilik usaha|kepala sekolah)\b/i.test(s)) return true;
  return false;
}

function extractAge(s: string): string | undefined {
  const marked = s.match(/\b(?:usia|umur|berusia|aged?)\s*(?:sekitar|awal|akhir)?\s*(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*(?:tahun|thn|years? old)?/i);
  const m = marked ?? s.match(/\b(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*(?:tahun|thn|years? old)\b/i);
  if (!m) return undefined;
  return `${m[1].replace(/\s+/g, '')} tahun`;
}

function extractRole(s: string): string | undefined {
  const lines = s.split('\n').map(x => x.trim().replace(/^[-*]\s*/, '')).filter(Boolean);
  const preferred = lines.find(x => /^(?:identitas\s*&\s*peran|peran(?:\s*&\s*jabatan)?|jabatan|profesi)\s*:/i.test(x));
  if (preferred) {
    const value = preferred.replace(/^[^:]+:\s*/, '').replace(/[.;]$/, '').trim();
    if (value) return value.slice(0, 260);
  }
  const rolePattern = /\b(?:chief executive officer|chief financial officer|chief operating officer|chief technology officer|chief legal officer|managing director|site general manager|head of [\p{L} &/-]+|direktur(?: utama)?|dokter|perawat|pengemudi|guru|founder|chairman|manager|kasir|mahasiswa|mahasiswi|pengacara|psikolog|insinyur|sultan|monarch|kepala sekolah|peracik jamu|meracik jamu|ahli masak|juru masak|housekeeper|pengasuh|sekretaris|personal assistant|store manager|project director|executive assistant|bidan|petani|pedagang)\b/iu;
  const fallback = lines.find(x => rolePattern.test(x));
  if (!fallback) {
    if (/mahir meracik jamu tradisional dan masakan desa/i.test(s)) return 'Ahli meracik jamu tradisional dan masakan desa';
    return undefined;
  }
  const m = rolePattern.exec(fallback);
  // Strip preceding kinship clauses (e.g. "Putri tunggal Hermawan Sutanto,")
  // so job title is stored in role while family relation remains separate.
  let value = fallback.slice(m?.index ?? 0);
  // Keep a compact job/position, not unrelated outfit or personality prose
  // that follows it in the same source bullet. Preserve explicitly labelled
  // multi-role lines above; this fallback is intentionally conservative.
  const sentenceEnd = value.search(/[.;!?]/);
  if (sentenceEnd >= 0) value = value.slice(0, sentenceEnd);
  const unrelatedClause = value.search(/,\s*(?:mertua|suami|istri|menggunakan|tinggal|berasal|sangat|menggemari|dahulu|kini)\b/i);
  if (unrelatedClause >= 0) value = value.slice(0, unrelatedClause);
  return value.replace(/[.,;:)\]]+$/, '').slice(0, 260).trim();
}

function extractRelationships(s: string): string[] {
  const lines = s.split('\n').map(x => x.trim().replace(/^[-*]\s*/, '')).filter(Boolean);
  const out: string[] = [];
  const relationPatterns = [
    /\b(?:putri|putra) tunggal\s+[^,(.;]+/i,
    /\b(?:putri|putra) kandung\s+[^,(.;]+/i,
    /\b(?:ibu kandung|ayah kandung|ibu biologis|ayah biologis|ayahanda|ibunda)\s+[^,.;]+/i,
    /\b(?:istri|suami)(?:\s+(?:sah|resmi))?\s+(?:dari|adalah)?\s*[^,.;]+/i,
    /\b(?:sepupu|keponakan|kakak kandung|adik kandung|mertua|sahabat karib|sahabat)\s+(?:dari\s+)?[^,.;]+/i,
    /\borang tua dari\s+[^,.;]+/i,
    /\bmenikah dengan\s+[^,.;]+/i,
    /\bdibesarkan bersama\s+[^,.;]+/i,
  ];
  for (const line of lines) {
    const labelled = /^(?:hubungan(?:\s+asmara)?|keluarga|relasi|relationship)\s*:/i.test(line);
    if (labelled) { out.push(line.slice(0, 300)); continue; }
    for (const re of relationPatterns) {
      const m = re.exec(line);
      if (m?.[0]) out.push(m[0].replace(/[.;,]+$/, '').trim());
    }
  }
  return unique(out).slice(0, 12);
}

function extractCharacterCatalog(text: string): CharacterRecord[] {
  const section = sectionBetween(text, /^1\.\s*KARAKTER/im, /^\s*2\.\s*TEMPAT/im);
  if (!section) return [];
  const records: CharacterRecord[] = [];
  const sectionOffset = text.search(/^1\.\s*KARAKTER/im);
  const baseLine = sectionOffset >= 0 ? text.slice(0, sectionOffset).split('\n').length - 1 : 0;
  for (const b of lineBlocks(section)) {
    if (!looksLikePerson(b.heading, b.body)) continue;
    const n = cleanPersonHeading(b.heading);
    if (n.name.length < 2 || n.name.length > 100) continue;
    // Composite family headings are expanded into separate character records.
    // The source bullets then provide each person's own facts, avoiding a
    // synthetic "Bapak & Ibu" or "Hermawan & Mami" pseudo-person.
    const composites: { sourceName: string; aliases: string[] }[] =
      /^Bapak\s*&\s*Ibu$/i.test(n.name) ? [{ sourceName: 'Bapak', aliases: ['Ayah Dhanu'] }, { sourceName: 'Ibu', aliases: ['Ibunda Dhanu'] }] :
      /^Hermawan Sutanto\s*&\s*Mami Citra$/i.test(n.name) ? [{ sourceName: 'Hermawan Sutanto', aliases: ['Papah Hermawan'] }, { sourceName: 'Mami Citra', aliases: ['Ibunda Nadia'] }] :
      /^Om Gunawan Sutanto\s*&\s*Tante Linda Tan$/i.test(n.name) ? [{ sourceName: 'Om Gunawan Sutanto', aliases: ['Om Gunawan'] }, { sourceName: 'Tante Linda Tan', aliases: ['Tante Linda'] }] :
      [{ sourceName: n.name, aliases: n.aliases }];
    for (const composite of composites) {
      const shortName = composite.sourceName.split(/\s+/).slice(0, 2).join(' ');
      const sourceLineRe = new RegExp(`^\\s*[-*]\\s*${escapeRegex(shortName)}(?:\\s*:|\\s+)`, 'i');
      let matchingLines = b.body.split('\n').filter(line => sourceLineRe.test(line));
      // The source sometimes stores two family members' facts in one bullet;
      // split at the explicit semicolon rather than assigning both facts to both.
      if (composites.length > 1 && /Om Gunawan.*Tante Linda/i.test(b.body)) {
        const family = b.body.split('\n').find(line => /^\s*[-*]\s*Orang tua dari Vanya/i.test(line));
        const joint = b.body.split('\n').find(line => /Om Gunawan.*Tante Linda/i.test(line));
        if (joint) {
          const parts = joint.split(/;\s*/);
          const mine = parts.find(part => new RegExp(escapeRegex(shortName.split(/\s+/).slice(0, 2).join(' ')), 'i').test(part));
          matchingLines = [family, mine ? `- ${mine}` : ''].filter(Boolean) as string[];
        }
      }
      const personBody = composites.length > 1 && matchingLines.length ? matchingLines.join('\n') : b.body;
      const inline = b.heading.includes(':') ? b.heading.slice(b.heading.indexOf(':') + 1).trim() : '';
      const identityText = `${composite.sourceName}: ${inline}\n${personBody}`;
      const profileLines = personBody.split('\n').map(x => x.trim()).filter(x => /^[-*]/.test(x));
      const facts = unique([...(inline.length > 20 ? [inline] : []), ...profileLines
        .map(x => x.replace(/^[-*]\s*/, '').trim())
        .filter(x => x.length > 25 && !/^[^:]{2,70}:$/.test(x) && !/^catatan peristiwa|^aktivitas |^tugas |^laporan |^transaksi |^pengadaan /i.test(x))])
        .slice(0, 10).map(x => x.slice(0, 340));
      records.push({
        id: `character:${slug(composite.sourceName)}`,
        name: composite.sourceName,
        aliases: composite.aliases,
        age: extractAge(identityText),
        role: extractRole(identityText),
        relationships: extractRelationships(identityText),
        facts,
        source: `section:characters#line:${baseLine + b.line}`,
        confidence: 0.82,
      });
    }
  }
  return records;
}

function extractNarrativeCharacters(text: string): CharacterRecord[] {
  const out: CharacterRecord[] = [];
  const lines = text.split('\n');
  const findLine = (re: RegExp) => {
    const i = lines.findIndex(line => re.test(line));
    return i >= 0 ? { line: i + 1, text: lines[i].trim() } : null;
  };
  const alvin = findLine(/Alvin\s*\(32 tahun, pemilik usaha ekspedisi di Belawan\)/i);
  if (alvin) out.push({
    id: 'character:ko-alvin', name: 'Ko Alvin', aliases: ['Alvin'], age: '32 tahun',
    role: 'Pemilik usaha ekspedisi di Belawan', relationships: ['Suami Cece Steffi.'],
    facts: ['Menawarkan armada truk kontainer dan layanan ekspedisi Belawan untuk kebutuhan logistik.'],
    source: `narrative#line:${alvin.line}`, confidence: 0.94,
  });
  const bambang = findLine(/Ir\. Bambang Rianto.*Direktur Utama PT Waskita Karya|Kediaman Pribadi Ir\. Bambang Rianto/i);
  if (bambang) out.push({
    id: 'character:bambang-rianto', name: 'Bambang Rianto', aliases: ['Ir. Bambang Rianto'], age: '58 tahun',
    role: 'Direktur Utama PT Waskita Karya (Persero) Tbk', relationships: ['Suami Bu Ratna.'],
    facts: ['Memimpin respons darurat Waskita Karya terkait proyek Balaraja.'],
    source: `narrative#line:${bambang.line}`, confidence: 0.92,
  });
  return out;
}

const STARTS = [
  'Rolls-Royce','Rolls Royce','Toyota','Lexus','Mercedes-Benz','Mercedes-Maybach','BMW','Honda','Adiputro','Scania','Komatsu','Gulfstream','AgustaWestland',
  'Google Pixel','iPhone','ThinkPad','iPad Pro','Samsung Galaxy','Samsung Odyssey','King Koil','Aireloom','Sleeptight','Informa Sleep','Bedding set','B&B Italia','Silver Cross','Bespoke Miniature Ride-On Electric','Chanel','Loro Piana','Dior','Burberry','Longchamp','Montblanc','Cartier','Patek Philippe','Rolex','Hermès Birkin','La Mer','Cincin Pink Diamond','Herman Miller','Pimax','Meta Quest','ASUS ROG','Razer','Audeze','Jura','Starlink','BCA Solitaire','Keris','Kyai ',
];
const START_RE = new RegExp(`(?:${STARTS.map(escapeRegex).sort((a,b)=>b.length-a.length).join('|')})`, 'gi');
function escapeRegex(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function splitKnownItems(raw: string): string[] {
  // Split only at known product starts. Commas inside a model, dimensions, or
  // prices remain part of the same item unless a new known make starts after it.
  const matches = [...raw.matchAll(START_RE)];
  if (matches.length <= 1) return [raw.trim()];
  const spans = matches.map(m => m.index ?? 0);
  const out: string[] = [];
  for (let i = 0; i < spans.length; i++) {
    const start = spans[i];
    const end = spans[i + 1] ?? raw.length;
    const item = raw.slice(start, end).trim().replace(/^[,;&\s]+|[,;&\s]+$/g, '');
    if (item) out.push(item);
  }
  return out.length ? out : [raw.trim()];
}

function categoryOf(s: string, sectionHeading: string): AssetCategory {
  const v = `${sectionHeading} ${s}`.toLowerCase();
  if (/rolls|toyota|lexus|mercedes|bmw|honda|man rr|adiputro|scania|komatsu|gulfstream|agustawestland|alphard|phantom|land rover|ride.on|hilux|hiace|prime mover|motor|mobil|kendaraan|bus|fleet|tronton|excavator|jet pribadi|golf.car/i.test(v)) return 'vehicle';
  if (/iphone|pixel|thinkpad|ipad|samsung|router|workstation|monitor|quest|pimax|rog|razer|audeze|starlink|server|asic|gadget|ponsel|perangkat|handphone|telepon|laptop|liquid.cooling|enthusiast rig/i.test(v)) return 'device';
  if (/bedding|sprei|linen|kasur|matras|king koil|aireloom|sleeptight|tencel|bed set|a lys bed|b&b italia/i.test(v)) return 'bedding';
  if (/sofa|kursi|meja|cabinet|lemari|furniture|furnitur|stroller|pram|kereta dorong/i.test(v)) return 'furniture';
  if (/jacket|jaket|kemeja|kebaya|blazer|scarf|syal|busana|clothing|pakaian/i.test(v)) return 'clothing';
  if (/tas|bag|bracelet|gelang|cincin|ring|watch|arloji|jam tangan|pen|tie|dasi|chanel|hermes|cartier|patek|rolex|mastercard|credit card|kartu kredit/i.test(v)) return 'accessory';
  if (/rumah|mansion|penthouse|villa|townhouse|estate|property|hunian/i.test(v)) return 'property';
  if (/utrogestan|injector|medical|farmasi|obat|mri|medis|gel /i.test(v)) return 'medical';
  return 'other';
}

function inferOwner(item: string, fullLine: string, sectionHeading: string): {
  ownerId?: string; ownerName?: string; ownerKind: OwnerKind; scope: AssetScope; operators: string[];
} {
  // Ownership must be established from the item's own phrase, not a nearby
  // sibling in a comma-separated catalogue line. This prevents e.g. "(Nadia)"
  // being overwritten by the next listed item "Toyota Alphard VVIP Keraton".
  const direct = item;
  const context = `${fullLine} ${sectionHeading}`;
  const lower = `${direct} ${context}`.toLowerCase();
  let ownerId: string | undefined;
  let ownerName: string | undefined;
  let ownerKind: OwnerKind = 'unknown';
  let scope: AssetScope = 'unknown';
  let operators: string[] = [];
  const named = [
    ['Nadia','nadia-sutanto'],['Dhanu','dr-dhanu-narendra'],['Dhanendra','abang-dhanendra'],['Dhania','dhania-sutanto-putri'],['Arkan','arkan'],['Catherine','catherine-amanda-tanujaya'],['Valerie','valerie'],['Suster Rini','suster-rini'],['Rini','suster-rini'],['Satria','mas-satria'],['David Kho','david-kho'],['Clarissa','clarissa-tan'],['Vanya','vanya-sutanto'],['Agus Kenthus','agus-kenthus'],['Bambang Gepeng','bambang-gepeng'],['Pak Ujang','pak-ujang'],['Ko Alvin','ko-alvin'],['Bambang Rianto','bambang-rianto'],
  ] as const;
  let explicit = '';
  for (const re of [
    /\bmilik(?:nya)?\s+([\p{L}][\p{L} .'-]{1,48})/iu,
    /\bkendaraan\s+pribadi\s+([\p{L}][\p{L} .'-]{1,48})/iu,
    /\bponsel\s+milik\s+([\p{L}][\p{L} .'-]{1,48})/iu,
    /\buntuk\s+([\p{L}][\p{L} .'-]{1,48})/iu,
  ]) {
    const m = direct.match(re);
    if (m) { explicit = m[1].trim().replace(/[.,;]+$/,''); break; }
  }
  const parenOwner = direct.match(/\(([^()]*)\)\s*$/)?.[1]?.trim();
  const candidateText = explicit || (parenOwner && parenOwner.length < 55 ? parenOwner : '');
  for (const [disp, id] of named) {
    if (candidateText && fold(candidateText).includes(fold(disp))) {
      ownerName = disp; ownerId = `character:${id}`; ownerKind = 'character'; scope = 'personal'; break;
    }
  }
  if (!ownerName && parenOwner && /^(Nadia|Dhanu|Dhanendra|Dhania|Arkan|Catherine|Valerie|Satria|Rini)$/i.test(parenOwner)) {
    const match = named.find(([d]) => fold(d) === fold(parenOwner));
    if (match) { ownerName = match[0]; ownerId = `character:${match[1]}`; ownerKind = 'character'; scope = 'personal'; }
  }
  if (/\bproject management\b/i.test(direct)) {
    ownerName = 'Narendra Tower Project Management'; ownerId = 'organization:narendra-hermawan'; ownerKind = 'organization'; scope = 'project-equipment';
    operators = ['Clarissa Tan', 'Vanya Sutanto'];
  }
  // Only classify organisation/fleet ownership when no specific character
  // owner has already been established.
  if (!ownerId && /\b(?:project management|Narendra Site Command|office|kantor|holding|Narendra[- ]?Hermawan|Narendra Corporation|Hermawan Group)\b/i.test(direct)) {
    ownerName = 'Narendra-Hermawan Corporate Group'; ownerId = 'organization:narendra-hermawan'; ownerKind = 'organization';
    scope = /project|site command/i.test(direct) ? 'project-equipment' : 'corporate-fleet';
  } else if (!ownerId && /\b(?:keraton|dinas keraton|pelat AB|kasultanan)\b/i.test(direct)) {
    ownerName = 'Kasultanan Ngayogyakarta Hadiningrat'; ownerId = 'organization:kasultanan-ngayogyakarta'; ownerKind = 'organization'; scope = 'institutional-fleet';
  } else if (!ownerId && /\b(?:kantor|holding|Narendra[- ]?Hermawan|Narendra Corporation|Hermawan Group|Narendra Site Command|Narendra Logistics|project management|fleet|armada)\b/i.test(direct)) {
    ownerName = /Hermawan Group/i.test(direct) ? 'Hermawan Group' : 'Narendra-Hermawan Corporate Group';
    ownerId = 'organization:narendra-hermawan'; ownerKind = 'organization';
    scope = /project|construction|excavator|site command/i.test(direct) ? 'project-equipment' : 'corporate-fleet';
  } else if (!ownerId && /\b(?:keluarga Dhanu|keluarga Dhanu & Suster Rini|operasional privat keluarga)\b/i.test(direct)) {
    ownerName = 'Dhanu household (Singapore transport)'; ownerId = 'household:dhanu-family'; ownerKind = 'household'; scope = 'household';
  } else if (!ownerId && /\b(?:rental|sewa|taksi|taxi|Golden Bird)\b/i.test(direct)) {
    ownerName = /Golden Bird/i.test(direct) ? 'Golden Bird transport service' : 'Rental vehicle provider (unspecified)';
    ownerId = /Golden Bird/i.test(direct) ? 'organization:golden-bird' : 'organization:vehicle-rental-provider'; ownerKind = 'organization'; scope = 'rental';
  } else if (!ownerId && /JetQuay Changi/i.test(context) && /\barmada penjemputan\b/i.test(context)) {
    ownerName = 'JetQuay Changi VVIP transfer fleet'; ownerId = 'organization:jetquay-changi'; ownerKind = 'organization'; scope = 'institutional-fleet';
  }
  if (/\b(?:Pak Ujang|Pak Wayan)\b/i.test(context)) operators.push(/Pak Ujang/i.test(context) ? 'Pak Ujang' : 'Pak Wayan');
  const opTag = direct.match(/\(([^)]*(?:Clarissa|Vanya)[^)]*)\)/i)?.[1];
  if (opTag) operators.push(...opTag.split(/[\/,&]/).map(x => x.trim()));
  return { ownerId, ownerName, ownerKind, scope, operators: unique(operators) };
}

function inferLocation(s: string, sectionHeading: string): { locationId?: string; locationName?: string } {
  const text = `${s} ${sectionHeading}`;
  const candidates = [
    ['Narendra Tower Lt 64 / The Sovereign Sanctuary', /(?:Lt\.?\s*64|Sovereign Sanctuary|Giri Manik)/i],
    ['Master Penthouse Casa de Luna, PIK 2', /(?:Casa de Luna|Royal Ocean Residences|Master Penthouse|Penthouse PIK 2)/i],
    ['The Legacy VVIP bus', /(?:The Legacy|bus VVIP|dek atas)/i],
    ['Mess Narendra Tower LG1-LG3', /(?:LG1.?LG3|mess|dormitori pegawai)/i],
    ['Hermawan Tower / Corporate Office', /(?:kantor|Hermawan Tower|SCBD|Sudirman)/i],
    ['Keraton Yogyakarta', /(?:Keraton|Kasultanan|pelat AB)/i],
    ['JetQuay Changi', /JetQuay Changi/i],
    ['Mansion Menteng', /(?:Mansion Menteng|Kediaman Menteng)/i],
    ['Rumah Limasan Ponjong', /(?:Rumah Limasan Ponjong|Ponjong)/i],
  ] as const;
  for (const [name, re] of candidates) if (re.test(text)) return { locationId: `location:${slug(name)}`, locationName: name };
  return {};
}

function extractQuantity(s: string): number | undefined {
  const m = s.match(/\b(\d{1,4})\s*(?:unit|buah|pcs|set|armada|rak|kursi|kasur)\b/i);
  return m ? Number(m[1]) : undefined;
}

function assetName(s: string): string {
  // A colon is common inside product headings/specs ("ThinkPad X1: Fedora").
  // Never discard the product name merely because its description follows a colon.
  return s.replace(/^[-*\s]+/, '').replace(/[.;]+$/, '').trim().slice(0, 220);
}

function makeAsset(itemRaw: string, fullLine: string, sectionHeading: string, source: string): AssetRecord | null {
  const name = assetName(itemRaw);
  if (!name || name.length < 4) return null;
  const category = categoryOf(name, sectionHeading);
  const owner = inferOwner(name, fullLine, sectionHeading);
  let location = inferLocation(name + ' ' + itemRaw, sectionHeading);
  if (!location.locationName && owner.ownerId === 'organization:jetquay-changi') location = { locationId: 'location:jetquay-changi', locationName: 'JetQuay Changi' };
  let scope = owner.scope;
  const itemContext = `${name} ${fullLine}`;
  // A product explicitly assigned to a named residence is household inventory,
  // while staff dormitory purchases belong to bulk procurement, not Nadia.
  if (scope === 'unknown' && /Sovereign Sanctuary|(?:Lt\.?\s*64.*Narendra Tower|Narendra Tower.*Lt\.?\s*64)/i.test(itemContext) && category === 'bedding') {
    owner.ownerId = 'household:dhanu-nadia'; owner.ownerName = 'Dhanu-Nadia household'; owner.ownerKind = 'household'; scope = 'household';
  }
  if (scope === 'unknown' && /Mess LG1.?LG3|dormitori pegawai/i.test(itemContext)) {
    owner.ownerId = 'organization:narendra-hermawan'; owner.ownerName = 'Narendra-Hermawan employee dormitory'; owner.ownerKind = 'organization'; scope = 'bulk-procurement';
  }
  if (scope === 'unknown' && /\b(?:180 unit|35 unit|80 unit|30 sasis|bulk|pengadaan|untuk mess)\b/i.test(itemContext)) scope = 'bulk-procurement';
  const descriptors = unique([
    ...((name.match(/\([^()]*\)/g) ?? []).map(x => x.slice(1,-1))),
    ...(location.locationName ? [`lokasi: ${location.locationName}`] : []),
    ...(owner.operators.length ? [`operator: ${owner.operators.join(', ')}`] : []),
  ]);
  let identityName = fold(name);
  if (category === 'vehicle' && /\balphard\b/i.test(name)) {
    identityName = 'toyota alphard';
  }
  if (category === 'vehicle' && /\bphantom\b/i.test(name) && owner.ownerId === 'character:nadia-sutanto') identityName = 'rolls royce phantom nadia';
  if (category === 'device' && /google pixel 10 pro fold\s*\(?black\)?/i.test(name)) identityName = 'google pixel 10 pro fold black';
  if (category === 'bedding' && /sleeptight signature.*blush peony rose/i.test(name)) identityName = 'sleeptight signature blush peony rose tencel 1200tc';
  if (category === 'bedding' && /informa sleep chiro care orthopedic queen 160x200/i.test(name)) identityName = 'informa sleep chiro care orthopedic queen 160x200';
  const locationKey = ['bedding','furniture','property'].includes(category) ? (location.locationId ?? 'location-unknown') : '';
  const stableUnknownDevice = category === 'device' && identityName === 'google pixel 10 pro fold black';
  const unknownEvidenceKey = owner.ownerKind === 'unknown' && !stableUnknownDevice ? source : '';
  const identity = [category, identityName, owner.ownerId ?? 'owner-unknown', scope, locationKey, unknownEvidenceKey].join('|');
  return {
    id: `asset:${slug(identity)}`,
    name,
    normalizedName: fold(name),
    category,
    ownerId: owner.ownerId,
    ownerName: owner.ownerName,
    ownerKind: owner.ownerKind,
    scope,
    locationId: location.locationId,
    locationName: location.locationName,
    operators: owner.operators,
    quantity: extractQuantity(name),
    descriptors,
    evidence: [source, fullLine.trim().slice(0, 600)],
    sourceSection: sectionHeading,
    confidence: owner.ownerKind === 'unknown' ? 0.55 : 0.88,
  };
}

function extractInventoryAssets(text: string): AssetRecord[] {
  const section = sectionBetween(text, /^3\.\s*ITEM\s*&\s*INVENTARIS/im, /^4\.\s*BISNIS/im);
  if (!section) return [];
  const lines = section.split('\n');
  const sectionOffset = text.search(/^3\.\s*ITEM\s*&\s*INVENTARIS/im);
  const baseLine = sectionOffset >= 0 ? text.slice(0, sectionOffset).split('\n').length - 1 : 0;
  let currentHeading = 'Inventory';
  const records: AssetRecord[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (/^\*\s+/.test(raw)) {
      currentHeading = raw.replace(/^\*\s+/, '').trim();
      // Some catalogue entries are complete assets in their heading, with
      // specs on the following indented lines (e.g. BCA card, Patek watch).
      if (/^(?:BCA Solitaire|Jam Tangan Patek|Custom Liquid-Cooling)/i.test(currentHeading)) {
        const detailLines: string[] = [];
        for (let k = i + 1; k < lines.length && !/^\*\s+/.test(lines[k]); k++) {
          const detail = lines[k].trim().replace(/^[-*]\s*/, '');
          if (detail && !/^detail:/i.test(detail)) detailLines.push(detail);
          else if (/^detail:/i.test(detail)) detailLines.push(detail.replace(/^detail:\s*/i, ''));
        }
        const detailText = detailLines.join(' ');
        const rec = makeAsset(currentHeading, `${currentHeading} ${detailText}`, 'Inventory item', `section:inventory#line:${baseLine + i + 1}`);
        if (rec) records.push(rec);
      }
      continue;
    }
    if (!/^\s+-\s+/.test(raw)) continue;
    let content = raw.trim().replace(/^[-*]\s+/, '');
    if (/^(?:detail|pc spec|monitor|vr|periferal|alokasi workload|transaksi ikonik|makanan|minuman|kuliner):/i.test(content)) continue;
    if (/^transaksi ikonik/i.test(content)) continue;
    if (/kuliner|minuman|camilan|makanan/i.test(currentHeading)) continue;
    // Join wrapped continuation lines only while they are ordinary indented
    // continuations, not a fresh bullet or section heading.
    let j = i + 1;
    while (j < lines.length && /^\s{4,}\S/.test(lines[j]) && !/^\s{4,}[-*]\s/.test(lines[j])) {
      content += ' ' + lines[j].trim(); j++;
    }
    const parts = splitKnownItems(content);
    for (const p of parts) {
      // Ignore an item phrase that is only a technical subcomponent; keep it if
      // the category is independently inventory-like.
      const rec = makeAsset(p, content, currentHeading, `section:inventory#line:${baseLine + i + 1}`);
      if (rec) records.push(rec);
    }
    i = j - 1;
  }
  return records;
}

function extractAlphardInstances(text: string): AssetRecord[] {
  const out: AssetRecord[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/\balphard\b/i.test(line)) continue;
    const nearby = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 2)).join(' ');
    const low = `${line} ${nearby}`.toLowerCase();
    let name = 'Toyota Alphard (context not specified)';
    let ownerId: string | undefined;
    let ownerName: string | undefined;
    let ownerKind: OwnerKind = 'unknown';
    let scope: AssetScope = 'unknown';
    let locationName: string | undefined;
    let operators: string[] = [];
    let confidence = 0.52;
    if (/milik ko alvin/.test(low)) {
      name = 'Toyota Alphard black personal vehicle (Ko Alvin)'; ownerId = 'character:ko-alvin'; ownerName = 'Ko Alvin'; ownerKind = 'character'; scope = 'personal'; confidence = 0.99;
    } else if (/jetquay haneda/.test(low)) {
      name = 'Toyota Alphard VIP JetQuay Haneda transfer fleet'; ownerId = 'organization:jetquay-haneda'; ownerName = 'JetQuay Haneda VIP ground-transfer fleet'; ownerKind = 'organization'; scope = 'institutional-fleet'; locationName = 'JetQuay Haneda'; confidence = 0.97;
    } else if (/kediaman pribadi ir\.? bambang rianto/.test(low) && /panggil supir.{0,80}alphard|siapkan alphard/i.test(line)) {
      name = 'Toyota Alphard (associated with Ir. Bambang Rianto residence; ownership unconfirmed)';
      locationName = 'Kediaman Pribadi Ir. Bambang Rianto, Patra Kuningan';
      confidence = 0.72;
    } else if (/golden bird/.test(low)) {
      name = 'Toyota Alphard Golden Bird taxi'; ownerId = 'organization:golden-bird'; ownerName = 'Golden Bird transport service'; ownerKind = 'organization'; scope = 'rental'; confidence = 0.96;
    } else if (/rental|sewa|pak wayan/.test(low)) {
      name = 'Toyota Alphard rental (Ponjong trip)'; ownerId = 'organization:vehicle-rental-provider'; ownerName = 'Rental vehicle provider (unspecified)'; ownerKind = 'organization'; scope = 'rental'; operators = /pak wayan/i.test(line) ? ['Pak Wayan'] : []; confidence = 0.94;
    } else if (/keraton|dinas keraton|pelat(?: khusus)? ab|rom[o]? danaswara/.test(low)) {
      name = 'Toyota Alphard black official Keraton fleet (AB plate)'; ownerId = 'organization:kasultanan-ngayogyakarta'; ownerName = 'Kasultanan Ngayogyakarta Hadiningrat'; ownerKind = 'organization'; scope = 'institutional-fleet'; locationName = 'Keraton Yogyakarta'; confidence = 0.98;
    } else if (/kantor|executive lounge|holding|narendra|hermawan|lot nomor satu|lot b1/.test(low)) {
      name = 'Toyota Alphard Executive Lounge VVIP corporate vehicle'; ownerId = 'organization:narendra-hermawan'; ownerName = 'Narendra-Hermawan Corporate Group'; ownerKind = 'organization'; scope = 'corporate-fleet'; locationName = 'Corporate VVIP Parking / Penthouse B1'; operators = /pak ujang/i.test(line) ? ['Pak Ujang'] : []; confidence = 0.97;
    }
    // A bare mention is not enough to create a canonical asset. Keep only
    // ownership/scope-qualified cars; otherwise it may be a passer-by's car.
    if (confidence < 0.8 && !locationName) continue;
    if (ownerKind === 'unknown' && !locationName) continue;
    const snippet = line.trim().slice(0, 650);
    const locId = locationName ? `location:${slug(locationName)}` : undefined;
    const canonicalName = 'toyota alphard';
    const identityLocation = ownerKind === 'unknown' ? (locId ?? '') : ''; 
    const id = `asset:${slug(['vehicle', canonicalName, ownerId ?? 'unknown', scope, identityLocation].join('|'))}`;
    const asset: AssetRecord = {
      id, name, normalizedName: fold(name), category: 'vehicle', ownerId, ownerName, ownerKind, scope,
      locationId: locId, locationName, operators, descriptors: [], evidence: [`narrative#line:${i + 1}`, snippet], sourceSection: 'Narrative cross-reference', confidence,
    };
    out.push(asset);
  }
  // Consolidate repeated mentions of the SAME resolved asset only; ambiguous
  // mentions remain isolated and never get attached to a guessed owner.
  const map = new Map<string, AssetRecord>();
  for (const a of out) {
    const prior = map.get(a.id);
    if (!prior) map.set(a.id, a);
    else {
      prior.evidence = unique([...prior.evidence, ...a.evidence]).slice(0, 12);
      prior.operators = unique([...prior.operators, ...a.operators]);
    }
  }
  return [...map.values()];
}

function explicitHouseholdAssets(text: string): AssetRecord[] {
  const specs: { key: string; name: string; ownerId: string; ownerName: string; ownerKind: OwnerKind; scope: AssetScope; location: string; category: AssetCategory; patterns: RegExp[]; evidence: RegExp }[] = [
    { key: 'sovereign-sanctuary', name: 'The Sovereign Sanctuary / Master Penthouse Suite, Narendra Tower Lt 64', ownerId: 'household:dhanu-nadia', ownerName: 'Dhanu-Nadia household', ownerKind: 'household', scope: 'household', location: 'Narendra Tower Lt 64 / The Sovereign Sanctuary', category: 'property', patterns: [/The Sovereign Sanctuary/i], evidence: /The Sovereign Sanctuary/i },
    { key: 'casa-de-luna-penthouse', name: 'Master Penthouse Casa de Luna, PIK 2', ownerId: 'household:dhanu-nadia', ownerName: 'Dhanu-Nadia household', ownerKind: 'household', scope: 'household', location: 'Master Penthouse Casa de Luna, PIK 2', category: 'property', patterns: [/The Master Penthouse.*Casa de Luna/i], evidence: /The Master Penthouse/i },
    { key: 'rumah-limasan-ponjong', name: 'Rumah Limasan Ponjong', ownerId: 'household:dhanu-parents', ownerName: 'Dhanu parents household', ownerKind: 'household', scope: 'household', location: 'Rumah Limasan Ponjong, Gunungkidul', category: 'property', patterns: [/Rumah Limasan Ponjong/i], evidence: /^\s*\* Rumah Limasan Ponjong/i },
    { key: 'townhouse-menteng', name: 'Townhouse Menteng', ownerId: 'household:dhanu-parents', ownerName: 'Dhanu parents household', ownerKind: 'household', scope: 'household', location: 'Townhouse Menteng, Jakarta Pusat', category: 'property', patterns: [/Townhouse Menteng/i], evidence: /Townhouse Menteng/i },
    { key: 'villa-hermawan', name: 'Villa Pribadi Hermawan, PIK 2', ownerId: 'character:hermawan-sutanto', ownerName: 'Hermawan Sutanto', ownerKind: 'character', scope: 'personal', location: 'Villa Pribadi Hermawan, PIK 2', category: 'property', patterns: [/Villa Pribadi Hermawan/i], evidence: /Villa Pribadi Hermawan/i },
    { key: 'mansion-menteng', name: 'Mansion Menteng / Kediaman Gunawan-Linda', ownerId: 'household:gunawan-linda', ownerName: 'Gunawan Sutanto & Linda Tan household', ownerKind: 'household', scope: 'household', location: 'Mansion Menteng, Jalan Teuku Umar', category: 'property', patterns: [/Mansion Menteng|Kediaman Menteng/i], evidence: /^\s*\* Kediaman Menteng/i },
    { key: 'vanya-pavilion', name: 'Paviliun sayap belakang Mansion Menteng (kamar Vanya)', ownerId: 'character:vanya-sutanto', ownerName: 'Vanya Sutanto (assigned room)', ownerKind: 'character', scope: 'household', location: 'Paviliun belakang Mansion Menteng', category: 'property', patterns: [/paviliun sayap belakang/i], evidence: /paviliun sayap belakang/i },
  ];
  const out: AssetRecord[] = [];
  const lines = text.split('\n');
  for (const spec of specs) {
    const matches: string[] = [];
    for (let i=0;i<lines.length;i++) if (spec.evidence.test(lines[i])) matches.push(`lorebook#line:${i+1} ${lines[i].trim().slice(0,500)}`);
    if (!matches.length) continue;
    out.push({
      id: `asset:property:${spec.key}`, name: spec.name, normalizedName: fold(spec.name), category: spec.category,
      ownerId: spec.ownerId, ownerName: spec.ownerName, ownerKind: spec.ownerKind, scope: spec.scope,
      locationId: `location:${slug(spec.location)}`, locationName: spec.location, operators: [], descriptors: [],
      evidence: matches.slice(0,8), sourceSection: 'Explicit property catalogue', confidence: 0.96,
    });
  }

  // Single-instance fixtures: these are different beds/bedding sets in
  // different homes, vehicles, or institutional rooms. Similar brand names
  // must not collapse to one generic "King Koil" inventory record.
  const bedSpecs: { key:string; name:string; ownerId?:string; ownerName?:string; ownerKind:OwnerKind; scope:AssetScope; location:string; evidence:RegExp; category?:AssetCategory; quantity?:number }[] = [
    { key:'sovereign-kingkoil', name:'King Koil Royal Masterpiece bed, The Sovereign Sanctuary', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Narendra Tower Lt 64 / The Sovereign Sanctuary', evidence:/King Koil Royal Masterpiece/i },
    { key:'casa-aireloom-grand', name:'Aireloom Karpen Grand King Bed, Casa de Luna Master Penthouse', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Penthouse Casa de Luna, PIK 2', evidence:/Aireloom Karpen Grand King Bed/i },
    { key:'limasan-kingkoil', name:'King Koil Tencel krem bed, kamar Dhanu di Rumah Limasan', ownerId:'household:dhanu-parents', ownerName:'Dhanu parents household / kamar Dhanu', ownerKind:'household', scope:'household', location:'Kamar Dhanu, Rumah Limasan Ponjong', evidence:/kasur King Koil Tencel krem/i },
    { key:'legacy-kingkoil', name:'King Koil Super King bed, Master Suite bus The Legacy', ownerId:'organization:narendra-hermawan', ownerName:'Narendra-Hermawan VVIP transport', ownerKind:'organization', scope:'corporate-fleet', location:'Master Suite bus The Legacy', evidence:/Master Suite Room: Kasur King Koil Super King/i },
    { key:'sovereign-sleeptight', name:'Sleeptight Signature Blush Peony Rose Tencel 1200TC bedding set', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Narendra Tower Lt 64 / The Sovereign Sanctuary', evidence:/Sleeptight Signature - Blush Peony Rose/i },
    { key:'nadia-baby-pink-bedding', name:'Silk baby-pink lace bedding set (Nadia collection)', ownerId:'character:nadia-sutanto', ownerName:'Nadia Sutanto', ownerKind:'character', scope:'personal', location:'Walk-in closet / Master Penthouse Casa de Luna, PIK 2', evidence:/Nadia.*bedding set|bedding set.*Nadia/i },
    { key:'staff-dorm-beds', name:'Informa Sleep Chiro Care Orthopedic Queen 160x200 (180 units)', ownerId:'organization:narendra-hermawan', ownerName:'Narendra-Hermawan employee dormitory', ownerKind:'organization', scope:'bulk-procurement', location:'Mess Narendra Tower LG1-LG3', evidence:/Informa Sleep Chiro Care Orthopedic Queen 160x200/i, quantity:180 },
    { key:'colossal-master-bed', name:'Aireloom Colossal Imperial Floral Sanctuary Square Emperor 240x240 bed', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/Kasur Colossal Square Emperor|Colossal Imperial Floral Sanctuary/i, category:'bedding' },
    { key:'colossal-divan-headboard', name:'Nordic solid pine divan and floating leather headboard, Aireloom Master Suite', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/Divan & Headboard|Rangka Divan & Headboard/i, category:'furniture' },
    { key:'colossal-lyocell-sets', name:'Bespoke Lyocell Tencel 1200TC bedding sets (Champagne Gold, Rose Dust, Charcoal Slate, Pearl White)', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/4 set Bedding Lyocell Tencel|4 Set Bedding Lyocell Tencel/i, category:'bedding', quantity:4 },
    { key:'colossal-nanofiber-pillows', name:'Nanofiber weighted cooling pillows 1.8kg', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/6 unit bantal Nanofiber Heavy-Weight/i, category:'bedding', quantity:6 },
    { key:'colossal-nanofiber-bolsters', name:'Nanofiber weighted cooling bolsters 2.0kg', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/4 unit guling Nanofiber Heavy-Weight/i, category:'bedding', quantity:4 },
    { key:'colossal-nanofiber-duvet', name:'Custom nanofiber duvet insert', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Master Suite, Casa de Luna Penthouse PIK 2', evidence:/Duvet Insert kustom nanofiber/i, category:'bedding', quantity:1 },
    { key:'penthouse-vvip-guest-bed', name:'Super King 200x200 bed, VVIP Guest Room', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'VVIP Guest Room, Casa de Luna Penthouse PIK 2', evidence:/Kamar Tamu VVIP \(Super King 200x200 cm\)/i, category:'bedding' },
    { key:'penthouse-arkan-rini-bed', name:'King 180x200 bed, Arkan and Suster Rini Room', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Arkan and Suster Rini Room, Casa de Luna Penthouse PIK 2', evidence:/Kamar Arkan & Sus Rini \(King 180x200 cm\)/i, category:'bedding' },
    { key:'penthouse-dhanendra-bed', name:'Queen 160x200 bed, Dhanendra Room', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Dhanendra Room, Casa de Luna Penthouse PIK 2', evidence:/Kamar Abang Dhanendra \(Queen 160x200 cm\)/i, category:'bedding' },
    { key:'penthouse-siti-bed', name:'Single 120x200 bed, Siti Service Room', ownerId:'household:dhanu-nadia', ownerName:'Dhanu-Nadia household', ownerKind:'household', scope:'household', location:'Siti Service Room, Casa de Luna Penthouse PIK 2', evidence:/Kamar Siti \/ Servis \(Single 120x200 cm\)/i, category:'bedding' },
  ];
  for (const spec of bedSpecs) {
    const matches: string[] = [];
    for (let i=0;i<lines.length;i++) if (spec.evidence.test(lines[i])) matches.push(`lorebook#line:${i+1} ${lines[i].trim().slice(0,500)}`);
    if (!matches.length) continue;
    const category: AssetCategory = spec.category ?? (/bedding|bed|sprei|kasur|pillow|bolster|duvet/i.test(`${spec.key} ${spec.name}`) ? 'bedding' : 'furniture');
    out.push({
      id:`asset:bedding:${spec.key}`, name:spec.name, normalizedName:fold(spec.name), category,
      ownerId:spec.ownerId, ownerName:spec.ownerName, ownerKind:spec.ownerKind, scope:spec.scope,
      locationId:`location:${slug(spec.location)}`, locationName:spec.location, operators:[],
      quantity: spec.quantity, descriptors:[], evidence:matches.slice(0,8),
      sourceSection:'Explicit home and bedding catalogue', confidence:0.95,
    });
  }
  return out;
}

function dedupeCharacters(records: CharacterRecord[]): CharacterRecord[] {
  const map = new Map<string, CharacterRecord>();
  for (const r of records) {
    const key = fold(r.name);
    const old = map.get(key);
    if (!old) map.set(key, r);
    else {
      old.aliases = unique([...old.aliases, ...r.aliases]);
      old.relationships = unique([...old.relationships, ...r.relationships]).slice(0, 16);
      old.facts = unique([...old.facts, ...r.facts]).slice(0, 24);
      old.age ??= r.age; old.role ??= r.role;
    }
  }
  return [...map.values()];
}

function dedupeAssets(records: AssetRecord[]): AssetRecord[] {
  const map = new Map<string, AssetRecord>();
  // The master inventory index and the later detailed invoice sometimes name
  // the same commissioned bed/bedding using different labels. When a detailed,
  // room-assigned record exists, treat the short unassigned catalogue mention
  // as corroborating evidence, not as a second physical object. This is narrow
  // alias reconciliation; other same-brand items remain separate by location.
  const aliasTargets: [RegExp, string][] = [
    [/^aireloom karpen colossal square emperor\b/i, 'asset:bedding:colossal-master-bed'],
    [/^bedding set sutra lyocell tencel 1200 thread count\b/i, 'asset:bedding:colossal-lyocell-sets'],
  ];
  const byId = new Map(records.map(a => [a.id, a]));
  const filtered = records.filter(a => {
    if (a.ownerKind !== 'unknown' || a.scope !== 'unknown' || a.locationId) return true;
    const targetId = aliasTargets.find(([pattern]) => pattern.test(a.name))?.[1];
    if (!targetId) return true;
    const target = byId.get(targetId);
    if (!target) return true;
    target.evidence = unique([...target.evidence, ...a.evidence]).slice(0, 16);
    target.descriptors = unique([...target.descriptors, ...a.descriptors]);
    return false;
  });
  const dedupeKey = (a: AssetRecord) => {
    const n = fold(a.name);
    if (/^sleeptight signature.*blush peony rose/.test(n)) return ['bedding','sleeptight-signature',a.ownerId ?? '',a.scope,a.locationId ?? ''].join('|');
    if (/^informa sleep chiro care orthopedic queen 160x200/.test(n)) return ['bedding','informa-sleep-chiro-care',a.ownerId ?? '',a.scope,a.locationId ?? ''].join('|');
    if (/aireloom karpen colossal square emperor|aireloom colossal imperial floral sanctuary/.test(n)) return ['bedding','aireloom-colossal-square-emperor',a.ownerId ?? '',a.scope,a.locationId ?? ''].join('|');
    if (/bedding set sutra lyocell tencel 1200 thread count|bespoke lyocell tencel 1200tc bedding sets/.test(n)) return ['bedding','lyocell-tencel-1200tc-master-suite-sets',a.ownerId ?? '',a.scope,a.locationId ?? ''].join('|');
    return a.id;
  };
  for (const a of filtered) {
    const key = dedupeKey(a);
    const old = map.get(key);
    if (!old) map.set(key, a);
    else {
      const mergedEvidence = unique([...old.evidence, ...a.evidence]).slice(0, 16);
      const mergedDescriptors = unique([...old.descriptors, ...a.descriptors]);
      const mergedOperators = unique([...old.operators, ...a.operators]);
      const quantity = Math.max(old.quantity ?? 0, a.quantity ?? 0) || undefined;
      // Prefer the explicit, higher-confidence canonical catalogue record while
      // preserving corroborating mentions from the narrative and inventory list.
      const winner = a.confidence > old.confidence ? a : old;
      map.set(key, { ...winner, evidence: mergedEvidence, descriptors: mergedDescriptors, operators: mergedOperators, quantity, confidence: Math.max(old.confidence, a.confidence) });
    }
  }
  return [...map.values()];
}

function attachExplicitBiologicalParentFacts(text: string, characters: CharacterRecord[]): void {
  const sourceLines = text.split('\n').map(line => line.trim().replace(/^[-*]\s*/, '')).filter(Boolean);
  const evidence = sourceLines.join('\n');
  const hasName = (line: string, name: string) => new RegExp('(?:^|[^\\p{L}\\p{N}])' + escapeRegex(name) + '(?:$|[^\\p{L}\\p{N}])', 'iu').test(line);
  for (const child of characters) {
    for (const parent of characters) {
      if (child.id === parent.id) continue;
      const childName = escapeRegex(child.name);
      const parentName = escapeRegex(parent.name);
      const motherPattern = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|ialah|is)\\s+)?(?:ibu kandung|ibu biologis|biological mother|real mother)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const fatherPattern = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|ialah|is)\\s+)?(?:ayah kandung|ayah biologis|biological father|real father)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const childPattern = new RegExp(childName + '\\s+(?:(?:adalah|merupakan|ialah|is)\\s+)?(?:anak kandung|putra kandung|putri kandung|biological child|biological son|biological daughter)\\s+(?:dari\\s+|of\\s+)?' + parentName, 'iu');
      const sharedParentPattern = characters.some(otherParent => {
        if (otherParent.id === parent.id || otherParent.id === child.id) return false;
        const otherName = escapeRegex(otherParent.name);
        const pair = '(?:' + parentName + '\\s+(?:dan|and)\\s+' + otherName + '|' + otherName + '\\s+(?:dan|and)\\s+' + parentName + ')';
        const parentsHadChild = new RegExp(pair + '\\s+(?:telah\\s+|sudah\\s+)?(?:memiliki|mempunyai|punya|had|have)\\s+(?:(?:anak|a child|a son|a daughter)\\s+(?:bernama|named)\\s+)?' + childName, 'iu');
        const parentHadChildWith = new RegExp(parentName + '[^\\n.]{0,80}\\b(?:telah\\s+|sudah\\s+)?(?:memiliki|mempunyai|punya|had|have)\\s+' + childName + '\\s+(?:bersama|with)\\s+' + otherName, 'iu');
        const otherParentHadChildWith = new RegExp(otherName + '[^\\n.]{0,80}\\b(?:telah\\s+|sudah\\s+)?(?:memiliki|mempunyai|punya|had|have)\\s+' + childName + '\\s+(?:bersama|with)\\s+' + parentName, 'iu');
        const childOfBoth = new RegExp(childName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:a|an)?\\s*(?:anak kandung|putra kandung|putri kandung|biological child|biological son|biological daughter)\\s+(?:dari|of)\\s+' + pair, 'iu');
        return parentsHadChild.test(evidence) || parentHadChildWith.test(evidence) || otherParentHadChildWith.test(evidence) || childOfBoth.test(evidence);
      });
      if (!motherPattern.test(evidence) && !fatherPattern.test(evidence) && !childPattern.test(evidence) && !sharedParentPattern) continue;
      const parentProfileEvidence = [parent.role ?? '', ...(parent.relationships ?? []), ...(parent.facts ?? [])].join(' ');
      const isMother = motherPattern.test(evidence) || /\b(?:mother|ibu kandung|ibu biologis)\b/iu.test(parentProfileEvidence);
      const isFather = fatherPattern.test(evidence) || /\b(?:father|ayah kandung|ayah biologis)\b/iu.test(parentProfileEvidence);
      const relationship = isMother ? 'biological mother' : isFather ? 'biological father' : 'biological parent';
      const knowledgePattern = new RegExp(childName + '[^\\n.]{0,180}(?:sudah|telah|pernah)\\s+(?:diberi tahu|diberitahu|dijelaskan|tahu|memahami)|(?:diberi tahu|diberitahu|dijelaskan|told|explained to)[^\\n.]{0,180}' + childName, 'iu');
      const childKnows = knowledgePattern.test(evidence);
      const knownByCharacterIds = [parent.id, ...(childKnows ? [child.id] : [])];
      child.relationshipFacts = uniqueRelationshipFacts([
        ...(child.relationshipFacts ?? []),
        {
          relatedCharacterId: parent.id,
          relatedCharacterName: parent.name,
          relationship,
          biological: true,
          knownByCharacterIds,
          details: childKnows ? `${child.name} has been explicitly told and knows this biological relationship.` : undefined,
        },
      ]);
      parent.relationshipFacts = uniqueRelationshipFacts([
        ...(parent.relationshipFacts ?? []),
        {
          relatedCharacterId: child.id,
          relatedCharacterName: child.name,
          relationship: 'biological child',
          biological: true,
          knownByCharacterIds,
          details: childKnows ? `${child.name} has been explicitly told and knows this biological relationship.` : undefined,
        },
      ]);
    }
  }
}

/** Extracts only explicitly stated adoption and legal-guardianship facts.
 * Adoption is a non-biological parent relationship; guardianship is a legal
 * responsibility and must never be promoted to parenthood by itself. */
function attachExplicitAdoptionAndGuardianshipFacts(text: string, characters: CharacterRecord[]): void {
  const evidence = text.split('\n').map(line => line.trim().replace(/^[-*]\s*/, '')).filter(Boolean).join('\n');
  for (const child of characters) {
    for (const parent of characters) {
      if (child.id === parent.id) continue;
      const childName = escapeRegex(child.name);
      const parentName = escapeRegex(parent.name);
      const adoptiveMother = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:ibu angkat|adoptive mother)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const adoptiveFather = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:ayah angkat|adoptive father)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const adoptiveParent = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:orang tua angkat|adoptive parent)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const adoptedChild = new RegExp(childName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:anak angkat|adopted child|adopted son|adopted daughter)\\s+(?:dari\\s+|of\\s+)?' + parentName, 'iu');
      const adoptionVerb = new RegExp(parentName + '\\s+(?:telah\\s+)?(?:mengadopsi|mengangkat)\\s+' + childName + '(?:\\s+sebagai\\s+anak(?:nya)?)?|'+parentName+'\\s+(?:has\\s+)?adopted\\s+'+childName, 'iu');
      const motherMatch = adoptiveMother.test(evidence);
      const fatherMatch = adoptiveFather.test(evidence);
      const adoptionMatch = motherMatch || fatherMatch || adoptiveParent.test(evidence) || adoptedChild.test(evidence) || adoptionVerb.test(evidence);
      const guardian = new RegExp(parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?(?:wali(?:\\s+(?:hukum|sah))?|legal guardian|guardian)\\s+(?:dari\\s+|of\\s+)?' + childName, 'iu');
      const underGuardianship = new RegExp(childName + '\\s+(?:berada\\s+di\\s+bawah\\s+perwalian|is\\s+under\\s+(?:the\\s+)?guardianship\\s+of)\\s+' + parentName, 'iu');
      const guardianMatch = guardian.test(evidence) || underGuardianship.test(evidence);
      if (!adoptionMatch && !guardianMatch) continue;
      const awarenessPattern = new RegExp(childName + '[^\\n.]{0,180}(?:sudah|telah|pernah)\\s+(?:diberi tahu|diberitahu|dijelaskan|tahu|memahami)|(?:diberi tahu|diberitahu|dijelaskan|told|explained to)[^\\n.]{0,180}' + childName, 'iu');
      const childKnows = awarenessPattern.test(evidence);
      const knownByCharacterIds = unique([parent.id, ...(childKnows ? [child.id] : [])]);
      if (adoptionMatch) {
        const relationship = motherMatch ? 'adoptive mother' : fatherMatch ? 'adoptive father' : 'adoptive parent';
        child.relationshipFacts = uniqueRelationshipFacts([
          ...(child.relationshipFacts ?? []),
          { relatedCharacterId: parent.id, relatedCharacterName: parent.name, relationship, biological: false, parentStatus: 'adoptive', knownByCharacterIds, details: 'Explicit adoption establishes a non-biological parent-child relationship; do not rewrite or erase any separately recorded biological parentage.' + (childKnows ? ' The child has explicitly been told and knows about the adoption.' : '') },
        ]);
        parent.relationshipFacts = uniqueRelationshipFacts([
          ...(parent.relationshipFacts ?? []),
          { relatedCharacterId: child.id, relatedCharacterName: child.name, relationship: 'adopted child', biological: false, parentStatus: 'adoptive', knownByCharacterIds, details: 'This is an explicitly recorded adoptive parent-child relationship, distinct from biological parentage.' },
        ]);
      }
      if (guardianMatch) {
        child.relationshipFacts = uniqueRelationshipFacts([
          ...(child.relationshipFacts ?? []),
          { relatedCharacterId: parent.id, relatedCharacterName: parent.name, relationship: 'legal guardian', biological: false, parentStatus: 'legal-guardian', knownByCharacterIds, details: 'This character is the explicitly recorded legal guardian, not automatically a biological or adoptive parent.' + (childKnows ? ' The child has explicitly been told about the guardianship.' : '') },
        ]);
        parent.relationshipFacts = uniqueRelationshipFacts([
          ...(parent.relationshipFacts ?? []),
          { relatedCharacterId: child.id, relatedCharacterName: child.name, relationship: 'ward (legal guardianship)', biological: false, parentStatus: 'legal-guardian', knownByCharacterIds, details: 'This character is the explicitly recorded ward; guardianship does not by itself establish biological or adoptive parentage.' },
        ]);
      }
    }
  }
}

function attachExplicitStepParentFacts(text: string, characters: CharacterRecord[]): void {
  const evidence = text.split('\n').map(line => line.trim().replace(/^[-*]\s*/, '')).filter(Boolean).join('\n');
  const spouseRoleOf = (spouse: CharacterRecord, parent: CharacterRecord): 'wife' | 'husband' | undefined => {
    const spouseName = escapeRegex(spouse.name);
    const parentName = escapeRegex(parent.name);
    const wife = new RegExp('(?:' + spouseName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?istri\\s+(?:dari\\s+|of\\s+)?' + parentName + '|' + parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?suami\\s+(?:dari\\s+|of\\s+)?' + spouseName + ')', 'iu');
    const husband = new RegExp('(?:' + spouseName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?suami\\s+(?:dari\\s+|of\\s+)?' + parentName + '|' + parentName + '\\s+(?:(?:adalah|merupakan|is)\\s+)?istri\\s+(?:dari\\s+|of\\s+)?' + spouseName + ')', 'iu');
    if (wife.test(evidence)) return 'wife';
    if (husband.test(evidence)) return 'husband';
    return undefined;
  };
  for (const child of characters) {
    const biologicalParents = (child.relationshipFacts ?? []).filter(fact => fact.biological && /\b(?:biological father|biological mother|biological parent|father|mother|ayah kandung|ibu kandung)\b/iu.test(fact.relationship));
    for (const parentFact of biologicalParents) {
      const parent = characters.find(character => character.id === parentFact.relatedCharacterId);
      if (!parent) continue;
      for (const spouse of characters) {
        if (spouse.id === parent.id || spouse.id === child.id) continue;
        const spouseRole = spouseRoleOf(spouse, parent);
        if (!spouseRole) continue;
        const isFather = /\b(?:father|ayah)\b/iu.test(parentFact.relationship);
        const isMother = /\b(?:mother|ibu)\b/iu.test(parentFact.relationship);
        const relationship = spouseRole === 'wife' ? 'stepmother (biological parent spouse)' : spouseRole === 'husband' ? 'stepfather (biological parent spouse)' : 'step-parent (biological parent spouse)';
        const biologicalParentIds = (child.relationshipFacts ?? []).filter(fact => fact.biological).map(fact => fact.relatedCharacterId);
        const relationshipKnownBy = unique([child.id, spouse.id, ...biologicalParentIds]);
        child.relationshipFacts = (child.relationshipFacts ?? []).map(fact =>
          fact.biological
            ? { ...fact, knownByCharacterIds: unique([...(fact.knownByCharacterIds ?? []), ...relationshipKnownBy]) }
            : fact
        );
        for (const biologicalParent of characters) {
          biologicalParent.relationshipFacts = (biologicalParent.relationshipFacts ?? []).map(fact =>
            fact.relatedCharacterId === child.id && fact.biological
              ? { ...fact, knownByCharacterIds: unique([...(fact.knownByCharacterIds ?? []), ...relationshipKnownBy]) }
              : fact
          );
        }
        const existingCoResidence = (child.relationshipFacts ?? []).some(fact => fact.relatedCharacterId === spouse.id && fact.coResident);
        const addressPattern = new RegExp('(?:' + escapeRegex(child.name) + '[^\n.]{0,180}(?:memanggil|menyapa|calls|addresses)[^\n.]{0,100}' + escapeRegex(spouse.name) + '[^\\n.]{0,60}' + '|' + escapeRegex(spouse.name) + '[^\n.]{0,100}(?:dipanggil|called)[^\n.]{0,100}' + escapeRegex(child.name) + '[^\\n.]{0,60}' + ')', 'iu');
        const addressEvidence = addressPattern.exec(evidence)?.[0] ?? '';
        const addressTerm = addressEvidence.match(/\b(?:bunda|mama|ibu|mom|mum)\b/iu)?.[0];
        const addressDetail = addressTerm ? ' The child uses the explicitly recorded affectionate maternal address "' + addressTerm + '".' : '';
        child.relationshipFacts = uniqueRelationshipFacts([
          ...(child.relationshipFacts ?? []),
          {
            relatedCharacterId: spouse.id,
            relatedCharacterName: spouse.name,
            relationship,
            biological: false,
            coResident: existingCoResidence,
            knownByCharacterIds: relationshipKnownBy,
            details: 'This is a social step-parent relationship through ' + parent.name + ', distinct from biological parentage.' + addressDetail,
          },
        ]);
        spouse.relationshipFacts = uniqueRelationshipFacts([
          ...(spouse.relationshipFacts ?? []),
          {
            relatedCharacterId: child.id,
            relatedCharacterName: child.name,
            relationship: isFather ? 'stepchild (spouse is biological father)' : 'stepchild (spouse is biological mother)',
            biological: false,
            coResident: existingCoResidence,
            knownByCharacterIds: relationshipKnownBy,
            details: 'The child is the biological child of ' + parent.name + '; this character is the child’s step-parent through their explicit marriage.',
          },
        ]);
      }
    }
  }
}

function attachExplicitCoResidenceFacts(text: string, characters: CharacterRecord[]): void {
  const clauses = text.split('\n').flatMap(line => line.split(/[,;]|\b(?:but|however|tetapi|namun|melainkan)\b/iu)).map(value => value.trim()).filter(Boolean);
  for (const clause of clauses) {
    if (!/\b(?:tinggal|serumah|berdomisili|lives|resides|living)\b[^.]{0,80}\b(?:bersama|with)\b|\b(?:bersama|with)\b[^.]{0,80}\b(?:tinggal|serumah|lives|resides|living)\b/iu.test(clause)) continue;
    const present = characters.filter(character =>
      new RegExp('(?:^|[^\\p{L}\\p{N}])' + escapeRegex(character.name) + '(?:$|[^\\p{L}\\p{N}])', 'iu').test(clause)
    );
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const left = present[i];
        const right = present[j];
        left.relationshipFacts = uniqueRelationshipFacts([
          ...(left.relationshipFacts ?? []),
          {
            relatedCharacterId: right.id,
            relatedCharacterName: right.name,
            relationship: 'co-resident household member',
            biological: false,
            coResident: true,
            knownByCharacterIds: [left.id, right.id],
          },
        ]);
        right.relationshipFacts = uniqueRelationshipFacts([
          ...(right.relationshipFacts ?? []),
          {
            relatedCharacterId: left.id,
            relatedCharacterName: left.name,
            relationship: 'co-resident household member',
            biological: false,
            coResident: true,
            knownByCharacterIds: [left.id, right.id],
          },
        ]);
      }
    }
  }
}

function uniqueRelationshipFacts(facts: CharacterRelationshipFact[]): CharacterRelationshipFact[] {
  const seen = new Set<string>();
  return facts.filter(fact => {
    const key = `${fact.relatedCharacterId}| ${fact.relationship.toLowerCase()} | ${(fact.knownByCharacterIds ?? []).slice().sort().join(',')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildLorebookCatalog(text: string): LorebookCatalog {
  const characters = dedupeCharacters([...extractCharacterCatalog(text), ...extractNarrativeCharacters(text)]);
  attachExplicitBiologicalParentFacts(text, characters);
  attachExplicitAdoptionAndGuardianshipFacts(text, characters);
  attachExplicitCoResidenceFacts(text, characters);
  attachExplicitStepParentFacts(text, characters);
  // The source has a separate, explicitly named household-marriage section.
  // Link the two canonical profiles from that evidence rather than relying on
  // pronouns or proximity between unrelated bullet points.
  const marriageHeading = /Dinamika Hubungan & Rumah Tangga\s*\(Dhanu Narendra\s*&\s*Nadia Sutanto\)/i;
  const marriageAt = text.search(marriageHeading);
  if (marriageAt >= 0) {
    const marriageBlock = text.slice(marriageAt, marriageAt + 5000);
    if (/Pernikahan|pernikahan/i.test(marriageBlock)) {
      const nadia = characters.find(c => c.id === 'character:nadia-sutanto');
      const dhanu = characters.find(c => c.id === 'character:dr-dhanu-narendra');
      if (nadia) nadia.relationships = unique([...nadia.relationships, 'Istri: dr. Dhanu Narendra (marriage section explicitly identifies their marriage).']);
      if (dhanu) dhanu.relationships = unique([...dhanu.relationships, 'Suami: Nadia Sutanto (marriage section explicitly identifies their marriage).']);
    }
  }
  const assets = dedupeAssets([...extractInventoryAssets(text), ...extractAlphardInstances(text), ...explicitHouseholdAssets(text)]);
  const warnings: string[] = [];
  if (!characters.length) warnings.push('No character profile section found. Check the heading "1. KARAKTER".');
  if (!assets.length) warnings.push('No inventory section found. Check the heading "3. ITEM & INVENTARIS".');
  const lines = text.split('\n').length;
  return { characters, assets, warnings, stats: { characters: characters.length, assets: assets.length, bytes: new TextEncoder().encode(text).byteLength, lines } };
}

export function mergeCatalog(base: LorebookCatalog, patch: Partial<Pick<LorebookCatalog, 'characters' | 'assets'>>): LorebookCatalog {
  return {
    ...base,
    characters: dedupeCharacters([...(base.characters ?? []), ...(patch.characters ?? [])]),
    assets: dedupeAssets([...(base.assets ?? []), ...(patch.assets ?? [])]),
    stats: { ...base.stats, characters: Math.max(base.stats.characters, patch.characters?.length ?? 0), assets: Math.max(base.stats.assets, patch.assets?.length ?? 0) },
  };
}

function mentionMatch(query: string, candidate: string): number {
  const q = new Set(words(query));
  const c = unique(words(candidate));
  if (!q.size || !c.length) return 0;
  let overlap = 0;
  for (const w of c) if (q.has(w)) overlap++;
  const recall = overlap / Math.min(c.length, Math.max(1, q.size));
  const precision = overlap / Math.max(1, c.length);
  const phrase = fold(query).includes(fold(candidate)) || fold(candidate).includes(fold(query)) ? 0.35 : 0;
  return Math.min(1.5, 0.7 * recall + 0.3 * precision + phrase);
}

export function findActiveCharacters(catalog: LorebookCatalog, query: string, context: string[] = [], limit = 12): { character: CharacterRecord; score: number }[] {
  const weighted = [{ text: query, w: 3 }, ...context.slice(-10).reverse().map((text, i) => ({ text, w: Math.pow(0.82, i + 1) }))];
  // A unique given name such as "Nadia" should activate the full profile. A
  // collision such as two different Sarahs must require a full name/alias.
  const firstNames = new Map<string, number>();
  for (const c of catalog.characters) {
    const f = fold(c.name).split(' ')[0];
    if (f) firstNames.set(f, (firstNames.get(f) ?? 0) + 1);
  }
  const has = (hay: string, phrase: string) => {
    const p = fold(phrase);
    return p.length > 1 && new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(p)}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(fold(hay));
  };
  const out: { character: CharacterRecord; score: number }[] = [];
  for (const character of catalog.characters) {
    let score = 0;
    const first = fold(character.name).split(' ')[0];
    for (const h of weighted) {
      const fullHit = [character.name, ...character.aliases].some(phrase => has(h.text, phrase));
      const uniqueGivenNameHit = !!first && firstNames.get(first) === 1 && has(h.text, first);
      if (fullHit || uniqueGivenNameHit) score += h.w;
    }
    if (score > 0) out.push({ character, score });
  }
  return out.sort((a,b)=>b.score-a.score || a.character.name.localeCompare(b.character.name)).slice(0,limit);
}

export function searchCatalog(catalog: LorebookCatalog, query: string, context: string[] = [], limit = 20): CatalogHit[] {
  const active = findActiveCharacters(catalog, query, context, 20);
  const activeIds = new Map(active.map(x => [x.character.id, x.score]));
  const text = [query, ...context.slice(-5)].join('\n');
  const inventoryIntent = /\b(?:mobil|kendaraan|car|vehicle|fleet|armada|barang|aset|inventaris|inventory|phone|ponsel|hp|handphone|laptop|gadget|kasur|sprei|bedding|bed|rumah|house|property|barang bawaan|punya|milik)\b/i.test(text);
  const hits: CatalogHit[] = [];
  for (const c of catalog.characters) {
    const score = activeIds.get(c.id) ?? 0;
    if (score > 0) hits.push({ kind: 'character', id: c.id, name: c.name, score: score + mentionMatch(text, `${c.name} ${c.role ?? ''}`), reason: ['nama/alias karakter aktif'] });
  }
  for (const a of catalog.assets) {
    const nameScore = mentionMatch(text, `${a.name} ${a.descriptors.join(' ')}`);
    const ownerScore = a.ownerId ? activeIds.get(a.ownerId) ?? 0 : 0;
    const ownerMention = a.ownerName && new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(fold(a.ownerName))}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(fold(text));
    let score = nameScore * 2.0 + ownerScore * (inventoryIntent ? 0.55 : 0.18) + (ownerMention ? 0.8 : 0);
    if (a.scope === 'unknown' && !ownerMention) score *= 0.8;
    // If query explicitly names another owner, penalize assets whose owner is
    // known to be different. Never transfer an item between characters.
    const namedOwners = active.filter(x => x.score >= 2.5);
    if (a.ownerId && namedOwners.length && !namedOwners.some(x => x.character.id === a.ownerId) && !ownerMention) score *= 0.25;
    if (inventoryIntent && ownerScore > 0) score += 0.2;
    if (score >= 0.35) hits.push({ kind: 'asset', id: a.id, name: a.name, score, reason: [nameScore ? 'nama/model/jenis barang cocok' : '', ownerScore ? `terkait pemilik ${a.ownerName}` : '', a.scope !== 'unknown' ? `scope ${a.scope}` : 'scope belum diketahui'].filter(Boolean) });
  }
  return hits.sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name)).slice(0,limit);
}

export function renderCharacterRecord(c: CharacterRecord): string {
  const out = [`[Character: ${c.name}]`, `Name: ${c.name}`];
  if (c.aliases.length) out.push(`Aliases: ${c.aliases.join('; ')}`);
  if (c.age) out.push(`Age: ${c.age}`);
  if (c.role) out.push(`Role/job: ${c.role}`);
  if (c.relationships.length) out.push(`Relationships: ${c.relationships.join(' | ')}`);
  if (c.facts.length) out.push(`Known facts: ${c.facts.slice(0, 10).join(' | ')}`);
  return out.join('\n');
}

export function renderAssetRecord(a: AssetRecord): string {
  const out = [`[Asset: ${a.name}]`, `Category: ${a.category}`];
  if (a.ownerName) out.push(`Owner: ${a.ownerName} (${a.ownerKind}; ${a.scope})`);
  else out.push(`Owner/scope: unknown (${a.scope})`);
  if (a.locationName) out.push(`Assigned location: ${a.locationName}`);
  if (a.operators.length) out.push(`Operator/assigned staff: ${a.operators.join(', ')}`);
  if (a.quantity) out.push(`Quantity: ${a.quantity}`);
  if (a.descriptors.length) out.push(`Details: ${a.descriptors.join('; ')}`);
  if (a.evidence[0]) out.push(`Evidence: ${a.evidence[0]}`);
  return out.join('\n');
}
