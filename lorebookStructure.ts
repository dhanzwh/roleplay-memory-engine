/**
 * Deterministic lorebook structuring for source-preserving ingestion.
 *
 * This module extracts searchable metadata from an entry without rewriting its
 * prose or claiming facts that are not explicitly present in the source.
 */

export type LoreEntryCategory =
  | "character"
  | "relationship"
  | "event"
  | "location"
  | "organization"
  | "world-rule"
  | "object"
  | "general";

export interface StructuredLoreEntry {
  schemaVersion: 1;
  category: LoreEntryCategory;
  title: string;
  dateLabel?: string;
  isoDate?: string;
  timeLabel?: string;
  location?: string;
  participants: string[];
  fields: Array<{ key: string; value: string }>;
  searchTags: string[];
  sourceLength: number;
  reviewedAt?: number;
  reviewedBy?: string;
  extraction: {
    date: "explicit" | "missing";
    location: "explicit" | "missing";
    participants: "explicit" | "missing";
  };
}

const clean = (value: string): string =>
  value.replace(/^\s*[-*•]+\s*/, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

const unique = (values: string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = clean(raw).replace(/[.,;:]+$/, "").trim();
    const key = value.toLocaleLowerCase("id");
    if (value && !seen.has(key)) {
      seen.add(key);
      out.push(value);
    }
  }
  return out;
};

function categoryFor(title: string, text: string): LoreEntryCategory {
  const probe = `${title}\n${text.slice(0, 1400)}`.toLocaleLowerCase("id");
  if (/\[event\s|\b(?:linimasa peristiwa|arsip peristiwa|event summary|event log)\b/.test(probe)) return "event";
  if (/\b(?:hubungan|relationship|pernikahan|perkawinan|kekerabatan|keluarga)\b/.test(probe)) return "relationship";
  if (/\b(?:karakter|characters|tokoh|profil tokoh|character profile)\b/.test(probe)) return "character";
  if (/\b(?:lokasi|location|tempat|geografi|geography)\b/.test(probe)) return "location";
  if (/\b(?:organisasi|perusahaan|organization|company|holding)\b/.test(probe)) return "organization";
  if (/\b(?:aturan dunia|world rule|aturan permanen|knowledge isolation|godmodding)\b/.test(probe)) return "world-rule";
  if (/\b(?:inventaris|kendaraan|perangkat|pusaka|barang|equipment|object)\b/.test(probe)) return "object";
  return "general";
}

function parseDate(text: string): { label?: string; iso?: string; time?: string } {
  const event = text.match(/\[Event\s+(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?\]/i);
  const full = event ?? text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s*[|,]\s*(\d{1,2}:\d{2}(?::\d{2})?))?/);
  if (!full) return {};
  const day = Number(full[1]);
  const month = Number(full[2]);
  const year = Number(full[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12 || year < 1) return {};
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { label: `${full[1]}/${full[2]}/${full[3]}`, iso, time: full[4] };
}

function parseLocation(text: string): string | undefined {
  const labelled = text.match(/(?:Waktu\s*&\s*Lokasi|Lokasi|Location|Tempat)\s*:\s*([^\n]+)/i);
  if (labelled) {
    const rawValue = clean(labelled[1]);
    const segments = rawValue.split(/[;|]/).map(clean).filter(Boolean);
    const value = segments[segments.length - 1] ?? rawValue;
    if (value && !/^(unknown|tidak diketahui)$/i.test(value)) return value.slice(0, 220);
  }
  const header = text.match(/\[(?:Event\s+)?[^\]]{6,90}\]\s*:\s*([^\n]+)/i);
  if (header) {
    const pipeParts = header[1].split("|").map(clean).filter(Boolean);
    const candidate = pipeParts.length > 1 ? pipeParts[pipeParts.length - 1] : "";
    if (candidate && !/^\d{1,2}:\d{2}/.test(candidate)) return candidate.slice(0, 220);
  }
  return undefined;
}

function parseParticipants(text: string): string[] {
  const normalized = text.replace(/\*\*/g, "");
  const match = normalized.match(/(?:Karakter\s+Terlibat|Characters\s+Involved|Participants|Tokoh\s+Terlibat)\s*:\s*([^\n]+)/i);
  if (!match) return [];
  return unique(match[1].split(/[,;|]/).map(clean)).slice(0, 40);
}

function parseFields(text: string): Array<{ key: string; value: string }> {
  const fields: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:[-*]\s*)?(?:\*\*)?([^:\n]{2,64}?)(?:\*\*)?\s*:\s*(\S.*)\s*$/.exec(line);
    if (!match) continue;
    const key = clean(match[1]);
    const value = clean(match[2]);
    const normalized = key.toLocaleLowerCase("id");
    if (!key || !value || seen.has(normalized)) continue;
    if (/^(event|lorebook|arsip naratif)$/i.test(key)) continue;
    seen.add(normalized);
    fields.push({ key: key.slice(0, 64), value: value.slice(0, 420) });
    if (fields.length >= 32) break;
  }
  return fields;
}

function titleFrom(title: string | undefined, text: string): string {
  const supplied = clean(title ?? "");
  if (supplied && !/^lorebook section$/i.test(supplied)) return supplied.slice(0, 120);
  const eventTitle = text.match(/\[Event\s+[^\]]+\]\s*:\s*([^\n]+)/i);
  if (eventTitle) return clean(eventTitle[1]).slice(0, 120);
  const first = text.split(/\r?\n/).map(clean).find(line => line.length >= 8);
  return (first || "Lorebook entry").slice(0, 120);
}

export function structureLorebookEntry(text: string, title?: string): StructuredLoreEntry {
  const source = String(text ?? "");
  const date = parseDate(source);
  const location = parseLocation(source);
  const participants = parseParticipants(source);
  const category = categoryFor(title ?? "", source);
  const entryTitle = titleFrom(title, source);
  const tags = [
    `type:${category}`,
    ...(date.iso ? [`date:${date.iso}`] : []),
    ...(location ? [`place:${location}`] : []),
    ...participants.map(name => `character:${name}`),
    ...parseFields(source).slice(0, 12).map(field => `field:${field.key}`),
  ];
  return {
    schemaVersion: 1,
    category,
    title: entryTitle,
    dateLabel: date.label,
    isoDate: date.iso,
    timeLabel: date.time,
    location,
    participants,
    fields: parseFields(source),
    searchTags: unique(tags).slice(0, 64),
    sourceLength: source.length,
    extraction: {
      date: date.iso ? "explicit" : "missing",
      location: location ? "explicit" : "missing",
      participants: participants.length ? "explicit" : "missing",
    },
  };
}

export function buildStructuredLoreSearchText(entry: StructuredLoreEntry): string {
  return [
    entry.title,
    entry.category,
    entry.dateLabel,
    entry.timeLabel,
    entry.location,
    ...entry.participants,
    ...entry.fields.flatMap(field => [field.key, field.value]),
    ...entry.searchTags,
  ].filter(Boolean).join(" ");
}
