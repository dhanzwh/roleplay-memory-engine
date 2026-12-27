# Release v3.8 — Episodic Memory & Geographic Identity

## Verification

- Strict TypeScript compilation completed successfully.
- Ten standalone test programs completed successfully, including episodic/geography regression tests.
- The v3.8 test covers two separate Uluwatu events at the same place, separate occasion retrieval, episode-linked duplicate isolation, exact Sweden/Switzerland IDs, country-filtered episode and ordinary BM25 memory retrieval, Stockholm-to-Sweden inference, output validation, private-event access, v3.7 save migration, and persistence round-trip.
- Clean-package compilation and tests must be rerun against the final extracted ZIP before release.

## New modules

- `episodicMemory.ts` — distinct event records, conservative local event-candidate discovery, event-level knowledge filtering, place/occasion/time search, and JSON persistence.
- `geographicIdentity.ts` — exact canonical country/place IDs, parent-child location hierarchy, country lock rendering, and generated-output validation.
- `countrySeedData.ts` — offline ISO 3166-1 country/territory names and explicitly reviewed aliases.
- `episodicGeography.test.ts` — regression tests for repeated visits, geography locks, source filtering, and persistence.

## Modified modules

- `memoryIntelligence.ts` — stores `episodeId` on source-backed records and uses it as an exact-duplicate boundary.
- `incrementalMemoryIndex.ts` — includes `episodeId` in record fingerprints so event relinking triggers index synchronization.
- `roleplayMemoryEngine.ts` — manages episodes and geography, infers country only from a trusted registered location ID, applies geographic filters to ordinary and episodic retrieval, validates output countries, and migrates v3.7 snapshots.

## Important limitations

- The original lorebook was not included in the v3.7 archive supplied for this turn, so the real-lorebook integration test was not run. No claim is made about actual-corpus recall, latency, or hash equality for the missing file.
- Automatic event extraction is intentionally conservative and candidate-only. It requires an exact registered location and an explicit local event cue. Review and complete all extracted details before accepting an event.
- Country demonyms are not exhaustive; register additional aliases only from trusted sources.
- The host roleplay application must call the APIs and validate generated output. The TypeScript package cannot prevent wrong answers if the app bypasses the context builder or validator.
