# Memory Engine Design v3.8 — Episodic Identity & Geographic Grounding

## Mission

v3.8 improves memory precision without requiring a large AI model. It treats a physical place, a visit to that place, the people who attended, the reason for the visit, and the country identity as different structured records.

The original lorebook and original roleplay messages remain immutable source text. The engine creates derived records and indexes only.

## 1. Place identity is not event identity

A canonical place record answers: **where is this?**

An episodic record answers: **what happened there, when, why, and who was involved?**

Example:

| Attribute | Honeymoon | Sixth-birthday party |
|---|---|---|
| Place ID | `location:venue:uluwatu-sixth-sense-villa` | `location:venue:uluwatu-sixth-sense-villa` |
| Episode ID | `episode:...:uluwatu-honeymoon` | `episode:...:sixth-birthday` |
| Kind | visit | celebration |
| Purpose | honeymoon | family birthday celebration |
| Occasion | honeymoon | first son's sixth birthday |
| Story period | honeymoon period | sixth-birthday period |
| Participants | only explicitly confirmed attendees | only explicitly confirmed attendees |

The two episodes can share a place ID, but they must never share an episode ID. The stable `episodeId` is also included in the source-memory duplicate key and incremental-index fingerprint. That prevents duplicate text associated with different visits from being displayed as one event.

## 2. Episodic memory data model

`episodicMemory.ts` stores `EpisodicMemoryRecord` with:

- Stable event ID, event kind and display title.
- Canonical place ID, display place name, and canonical country ID.
- Purpose, occasion, human-readable time label, and optional world-time start/end.
- Explicit participant character IDs.
- Planned / active / completed / cancelled / unknown event state.
- Candidate / accepted / disputed / rejected / archived review state.
- Explicit access grants and provenance links to source memory IDs and source references.
- Confidence, tags, curator notes, and exact evidence excerpt for automatically suggested candidates.

Default creation is conservative: `reviewStatus` defaults to `candidate` and `status` defaults to `unknown`. The engine never treats a detected travel phrase as proof that an event was completed.

## 3. Conservative local event discovery

`suggestEpisodeCandidates()` uses bounded local rules, not a generative model. It requires:

1. An allowed source type (default: immutable lorebook or manual curation).
2. A complete exact registered place phrase in the same sentence.
3. An explicit event or occasion cue.

Current occasion cues include honeymoon / bulan madu and birthday / ulang tahun, including a small sixth-birthday cue. Generic trip / visit / holiday language can suggest a journey when no special occasion is present.

If a source sentence contains both honeymoon and birthday cues, the extractor creates two different review candidates with separate stable IDs. It stores the exact source sentence in `evidenceText`. It does not infer missing attendees, exact dates, or completion.

The extraction vocabulary is deliberately limited. More cues can be added when supported by the user's lorebook language and tested with labelled examples. For references such as "we went there again" where the location is omitted, the host application must resolve the antecedent and explicitly create/link the episode. The engine will not guess.

## 4. Geographic identity layer

`geographicIdentity.ts` provides stable country IDs using ISO 3166-1 alpha-2 codes. `countrySeedData.ts` provides an offline seed list of 249 country/territory identities from the installed pycountry 24.6.1 / ISO 3166-1 dataset.

Key identities:

| Display / alias | Canonical ID |
|---|---|
| Sweden | `country:SE` |
| Swedish | `country:SE` |
| Swedia | `country:SE` |
| Switzerland | `country:CH` |
| Swiss | `country:CH` |
| Indonesia | `country:ID` |

Only aliases actually included in the curated seed are accepted. Exact canonical names and formal names are seeded for all rows; reviewed demonyms are intentionally sparse. Other local names, demonyms, and historic labels must be registered from trusted source evidence.

Country resolution uses normalized exact phrase boundaries. It does not use stemming, fuzzy edit distance, phonetic matching, or embedding similarity. A misspelling such as `Swedn` remains unresolved instead of becoming Sweden or Switzerland.

Locations are registered below a required canonical country. A region can contain a city or venue via `parentId`. An exact query mentioning a parent region expands to its registered descendants, so a query for Bali can retrieve an event attached to a villa inside Bali. A child venue also contributes its registered country to the active country lock.

## 5. Hard geographic retrieval filters

The country lock is established from:

- Exact canonical country names and registered aliases in the current query.
- Exact registered city / region / venue names in the current query, using their country ID.

Then the engine applies the same country allowlist to two independent result paths:

1. Episodic event retrieval filters by country ID and exact registered place / descendant IDs.
2. Ordinary source-memory retrieval is post-filtered after BM25/semantic search. A memory explicitly associated with a different country via its text, tags, registered location ID, or linked episode is excluded.

Generic memories that contain no country identity can remain eligible because they may still be relevant. If a generic memory has a linked episode or registered location, that structured identity is used instead of guessing from its wording.

This ordering matters: lexical ranking must not override a canonical identity constraint. Retrieval ranks candidates; country IDs decide whether a candidate is geographically compatible.

## 6. Generated-output validation

After the roleplay model drafts a response, the host application calls `validateGeneratedGeography()` with the country IDs returned by `buildContext()`.

If the active query is Sweden-only, a generated mention of Switzerland or Swiss is a hard mismatch. If the user explicitly asked to compare Sweden and Switzerland, both IDs may be passed as allowed. The application should repair or reject invalid output and run the check again before display.

The compact prompt guard names the expected country and a small set of known confusable country pairs. It does not enumerate all 249 country names in every prompt. The validator still recognizes all seeded canonical country names and registered aliases.

Text validation cannot understand every geographic paraphrase or infer a country from an unregistered place name. Keep the structured `countryId`, exact location ID, and source evidence alongside the prompt, and register additional trusted locations where needed.

## 7. BM25 diagnosis and limits

BM25 is a lexical ranking function. It does not inherently understand that `Sweden` and `Switzerland` are different canonical entities, nor that two references to the same villa represent separate visits.

Inspection of `lorebookSearch.ts` shows a default candidate pool of 150 per retriever and a default final limit of 60. Query expansion includes token forms, synonyms, fuzzy alternatives, pseudo-relevance feedback, and time/place features. Such expansion can improve recall but must be followed by exact identity validation. The fuzzy threshold is configured to 0.6 with up to three alternatives per query term. These settings do not prove that Sweden was directly transformed into Swiss; common trip terms or a retrieved near-match could have contributed.

Possible causes of the user's original wrong-country response include broad chunk boundaries, candidate-pool competition, similar snowy-travel vocabulary, incomplete country metadata, expanded retrieval candidates, excessive/irrelevant context, or an LLM substitution during generation. The precise cause cannot be established without the actual lorebook, the exact query, retrieved top-k trace, and final prompt.

Raising the corpus size limit, BM25 result limit, or context window alone would not solve the identity problem. v3.8 adds structured event identity, a hard country allowlist, and generated-output checks.

## 8. Memory access and review rules

Episodic memories have the same access vocabulary as source memories. In strict NPC mode, every character receiving the same generated context must have explicit access through public visibility, knownBy, witnessedBy, or toldTo. Being a participant is not automatically sufficient unless the host has explicitly decided that participation grants knowledge of that event.

Candidates, disputed records, rejected records, and archived records are excluded from normal prompt retrieval. The discovery API only suggests candidates; the host review workflow must approve and complete an event when its source evidence supports that action.

## 9. Persistence and migration

The main `RoleplayMemoryEngine` snapshot moves to version 2 and contains:

- Source memory records and index manifest.
- Episodic memory store snapshot.
- Geographic registry snapshot.

The loader still accepts v3.7 version-1 snapshots. Legacy records are retained. The migration supplies an empty episode store and the default country/location registry; it does not invent visit records from old chat text.

All event and country data are derived sidecars. They must be stored separately from the immutable raw lorebook.

## 10. Complexity and resource model

The new v3.8 event and geography layers are deterministic TypeScript structures. They do not invoke an LLM. Country lookup scans a small fixed registry; episode retrieval scans event records and scores a bounded set of text fields; event discovery scans configured source records and uses exact registered phrases and conservative cues. The application can bound candidate discovery with `maxCandidates` and event context with `maxEpisodes` / token budget.

This is not a claim of constant-time lookup for an arbitrarily large event ledger. If the campaign grows to millions of events, add a dedicated location/time/participant inverted index while preserving the same exact-ID filters and event identity model.
