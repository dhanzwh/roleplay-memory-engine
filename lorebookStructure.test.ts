import { buildStructuredLoreSearchText, structureLorebookEntry } from "./lorebookStructure";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function equal<T>(actual: T, expected: T, message: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const eventSource = `- [Event 05/05/2026 19:02:00]: **Waktu & Lokasi:** Selasa, 5 Mei 2026, pukul 19:02 WIB; Sayap Timur Tenda Balai Desa Ponjong, Gunungkidul.
- **Karakter Terlibat:** User, Retno Kusumaningrum, Nadia Sutanto.
- **Kronologi:** Retno menahan percakapan dan menunggu instruksi.`;
const event = structureLorebookEntry(eventSource, "Linimasa Peristiwa");
equal(event.category, "event", "event category");
equal(event.isoDate, "2026-05-05", "normalized event date");
equal(event.timeLabel, "19:02:00", "event time");
assert(event.location?.includes("Sayap Timur Tenda Balai Desa Ponjong"), "event location is extracted from the Waktu & Lokasi field");
equal(event.participants, ["User", "Retno Kusumaningrum", "Nadia Sutanto"], "explicit participants");
assert(event.searchTags.includes("type:event"), "event type tag");
assert(event.searchTags.includes("date:2026-05-05"), "normalized date tag");
assert(event.searchTags.includes("character:Retno Kusumaningrum"), "participant tag");

const character = structureLorebookEntry(`* Nadia Sutanto
  - Identitas & Peran Utama: Istri Dhanu dan ibu lima anak.
  - Kepribadian: Tegas, hangat, dan protektif.`, "Karakter & Detail Tokoh");
equal(character.category, "character", "character category");
equal(character.participants.length, 0, "descriptive prose is not misread as participants");
assert(character.fields.some(field => field.key === "Kepribadian"), "labelled profile fields are extracted");

const sparse = structureLorebookEntry("Nadia tersenyum lalu kembali duduk di sofa.", "Scene note");
equal(sparse.isoDate, undefined, "missing date stays missing");
equal(sparse.location, undefined, "missing location stays missing");
equal(sparse.participants, [], "missing participants stay missing");
equal(sparse.extraction, { date: "missing", location: "missing", participants: "missing" }, "missing metadata status");

const raw = "Pada 05/05/2026. Location: Balai Desa Ponjong.";
const first = buildStructuredLoreSearchText(structureLorebookEntry(raw, "Event"));
const second = buildStructuredLoreSearchText(structureLorebookEntry(raw, "Event"));
equal(first, second, "structured search text is deterministic");
assert(first.includes("2026-05-05"), "search text includes normalized date");
assert(first.includes("Balai Desa Ponjong"), "search text includes place");
equal(raw, "Pada 05/05/2026. Location: Balai Desa Ponjong.", "source text remains unchanged");

console.log("Structured lorebook extraction regressions passed.");
