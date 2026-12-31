import test from "node:test";
import assert from "node:assert/strict";
import { buildStructuredLoreSearchText, structureLorebookEntry } from "./lorebookStructure";

test("structures event summaries into date, location, participants and typed search tags", () => {
  const source = `- [Event 05/05/2026 19:02:00]: **Waktu & Lokasi:** Selasa, 5 Mei 2026, pukul 19:02 WIB; Sayap Timur Tenda Balai Desa Ponjong, Gunungkidul.
- **Karakter Terlibat:** User, Retno Kusumaningrum, Nadia Sutanto.
- **Kronologi:** Retno menahan percakapan dan menunggu instruksi.`;
  const entry = structureLorebookEntry(source, "Linimasa Peristiwa");
  assert.equal(entry.category, "event");
  assert.equal(entry.isoDate, "2026-05-05");
  assert.equal(entry.timeLabel, "19:02:00");
  assert.match(entry.location ?? "", /Sayap Timur Tenda Balai Desa Ponjong/);
  assert.deepEqual(entry.participants, ["User", "Retno Kusumaningrum", "Nadia Sutanto"]);
  assert.ok(entry.searchTags.includes("type:event"));
  assert.ok(entry.searchTags.includes("date:2026-05-05"));
  assert.ok(entry.searchTags.includes("character:Retno Kusumaningrum"));
});

test("structures character entries without treating descriptive prose as a participant list", () => {
  const source = `* Nadia Sutanto
  - Identitas & Peran Utama: Istri Dhanu dan ibu lima anak.
  - Kepribadian: Tegas, hangat, dan protektif.`;
  const entry = structureLorebookEntry(source, "Karakter & Detail Tokoh");
  assert.equal(entry.category, "character");
  assert.equal(entry.participants.length, 0);
  assert.ok(entry.fields.some(field => field.key === "Kepribadian"));
});

test("keeps missing metadata explicitly missing and does not invent dates or places", () => {
  const entry = structureLorebookEntry("Nadia tersenyum lalu kembali duduk di sofa.", "Scene note");
  assert.equal(entry.isoDate, undefined);
  assert.equal(entry.location, undefined);
  assert.deepEqual(entry.participants, []);
  assert.deepEqual(entry.extraction, { date: "missing", location: "missing", participants: "missing" });
});

test("builds a deterministic searchable metadata string while preserving source text outside the parser", () => {
  const source = "Pada 05/05/2026 di Balai Desa Ponjong.";
  const entry = structureLorebookEntry(source, "Event");
  const first = buildStructuredLoreSearchText(entry);
  const second = buildStructuredLoreSearchText(structureLorebookEntry(source, "Event"));
  assert.equal(first, second);
  assert.match(first, /2026-05-05/);
  assert.match(first, /Balai Desa Ponjong/);
  assert.equal(source, "Pada 05/05/2026 di Balai Desa Ponjong.");
});
