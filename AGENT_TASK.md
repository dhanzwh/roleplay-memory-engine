# Coding Agent Task: Integrate the Roleplay Memory Engine


> **Version implementation rule:** Before implementing or integrating any numbered upgrade, read [AGENT_UPGRADE_GUIDE.md](./AGENT_UPGRADE_GUIDE.md), identify the exact target-version section, and follow its target files, non-duplication checks, tests, and acceptance criteria. Earlier versions are prerequisites to reuse, not instructions to reimplement. Do not invent a v4.1 scope; no v4.1 milestone is currently documented.

Repository: https://github.com/dhanzwh/roleplay-memory-engine

Read this file and `docs/INTEGRATION_SPEC.md` before changing code.

## Mission

Integrate the roleplay memory/retrieval engine into the user's existing roleplay application. Treat this repository as the canonical project handoff and requirements reference. Integrate actual source modules supplied by the user or present in the host application. Do not fabricate missing v3.x/v4.0 modules or claim that described features already exist.

The user may attach individual files rather than a ZIP. Preserve their directory relationships when possible. If an expected file is absent, report it as missing and continue only where safe.

## Phase 0: Inventory first, no destructive edits

1. Inspect the complete host application structure, package manifests, TypeScript configuration, Android Gradle configuration, persistence layer, roleplay request pipeline, prompt/context builder, and save/load flow.
2. Inventory every supplied engine module and its version. Record actual paths, exports, imports, dependencies, and tests.
3. Identify the exact lorebook file used by the application. Do not open it for editing or run formatters against it.
4. Identify existing retrieval and memory behavior. Do not replace a working implementation before the new path has parity tests.
5. Produce an integration report with:
   - files inspected;
   - modules present and missing;
   - current runtime and platform constraints;
   - integration points;
   - migration risks;
   - tests that can run now;
   - blockers requiring user input.
6. If there is no actual engine source to integrate, stop before inventing an implementation. Propose the smallest next file set needed from the user.

## Absolute data-integrity contract: original lorebook is immutable

This is a hard requirement, not a preference.

- The original lorebook is read-only source material and must remain byte-for-byte identical.
- Never normalize, rewrite, clean, reformat, split, rename, merge, or replace it.
- Never write derived metadata or indexes back into the lorebook.
- Put all derived data in separate locations: sidecar files, databases, indexes, caches, or generated artifacts.
- Record the original file path, byte length, and SHA-256 before testing.
- Recalculate SHA-256 after integration, tests, migrations, and any operation that might touch the source.
- If the hash changes, stop, report the violation, restore from a verified backup only with explicit authorization, and do not conceal the change.
- Do not commit the lorebook or private roleplay data to this repository.

## Integration principles

- Preserve existing public APIs where practical. If an API must change, provide adapters and migration notes.
- Use strict TypeScript types and explicit schemas for persisted data.
- Keep retrieval deterministic where possible and expose scoring/debug metadata.
- Separate candidate discovery from hard eligibility filtering and final ranking.
- Keep semantic retrieval optional. A missing, invalid, or unavailable model must fall back safely to lexical retrieval.
- Do not let semantic similarity bypass identity, geography, chronology, episode, or character-knowledge restrictions.
- Avoid silent data loss. Migrations must be versioned, idempotent where possible, and backed by rollback instructions.
- Add explanatory comments to executable code, especially non-obvious algorithms, invariants, integration boundaries, and Android/model contracts. Comments should explain purpose and reasoning, not merely restate syntax.
- Do not use broad automated formatting over unrelated files.

## Required behavior to preserve or implement

### Retrieval and ranking

- BM25/BM25F lexical retrieval as a reliable baseline.
- Field-aware scoring where the corpus schema supports it.
- Reciprocal Rank Fusion (RRF) for combining independent ranked candidate lists.
- Optional ColBERT-style token-level late-interaction retrieval/reranking.
- Bounded candidate pools and bounded context output.
- Explicit score/provenance diagnostics for each selected memory.
- Do not introduce LambdaMART until there are real, labelled relevance judgments and a reproducible evaluation pipeline.

### Identity and geographic correctness

- Resolve entities to canonical IDs. Do not rely on fuzzy string similarity as the final identity decision.
- Keep Sweden (`country:SE`) and Switzerland (`country:CH`) distinct. Aliases such as Swedish/Swedia must resolve to Sweden; Swiss must resolve to Switzerland. Never cross-substitute them.
- A parent location may retrieve registered child locations where the location hierarchy explicitly supports it, such as Bali to a registered Uluwatu location.
- Distinguish a place identity from a visit/episode identity. Multiple visits to the same villa or city are separate episodes with their own dates, participants, and event context.
- Do not invent attendance, travel, dates, or event participation when the source does not establish them.
- Hard identity/geography constraints must be applied before semantic ranking can influence selection.

### Character knowledge boundaries

- A character may only recall or act on information they know, witnessed, were told, or could reasonably infer under the application's explicit rules.
- The narrator/user may know more than an NPC. Do not leak private scenes, conversations, or facts to NPCs without a knowledge-acquisition event.
- Track provenance for character knowledge: witnessed, heard, read, told, inferred, or unknown, as supported by the actual schema.
- Do not assume every NPC was present, heard a line, or observed an action just because it occurred in the current scene.

### Character voice and language competence

- Preserve individual speech patterns and relationship-sensitive register. Do not flatten every NPC into generic formal Indonesian.
- Satria Dirgantara is Dhanu's friend, CLO, right-hand man, and older brother of Siska. He is not Dhanu's biological brother. `Mas Satria` is a possible form of address, but the honorific alone does not establish blood relation.
- Satria is subordinate to Dhanu, the CEO. His dialogue to Dhanu must remain respectful; do not use casual `gue/lu` toward Dhanu. Contextual forms include `saya/kamu` or `saya/Pak Dhanu`.
- Satria is Hermawan's employee/subordinate and addresses him as `Pak Hermawan`, not `Papah`.
- Hermawan is Dhanu's father-in-law. Dhanu may address him as `Papah Hermawan` or `Papah`. Nadia and Mami Citra also call him `Papah`. Mami Citra is Hermawan's wife and Nadia's mother. In this family context, `Papah` is an affectionate father-figure address, not a universal title.
- Dhanu's biological parents are unnamed and are referred to as Bapak and Ibu. Do not conflate them with Nadia's parents.
- Pak Ujang is Sundanese. He speaks Indonesian and Sundanese, not Javanese. A trip to Yogyakarta must not cause him to become fluent in Javanese. He may mix Sundanese with Indonesian.
- Do not invent voice profiles for NPCs when curated source data is absent. Use a safe neutral fallback and mark it as unconfigured.

### Turn parsing and scene continuity

The user's input may mix stage directions and dialogue. Example:

```text
*aku sarapan dan minum kopi.*
"Bunda, Abang Dhanendra mau ikut bareng papi sekalian gak ke sekolahnya? Kan searah biar sekalian berangkat."
```

Parse the first line as narration/action and the quoted sentence as spoken dialogue. Preserve speaker and addressee when known. Do not treat narration as spoken dialogue. Do not assume every NPC witnessed the action or heard the dialogue.

### Causal and temporal memory

- A sequence in time is not automatically a causal relationship.
- Candidate causal links need provenance and an explicit review/acceptance state where the product design requires it.
- Preserve event timestamps, uncertainty, and source provenance.
- Support corrections and rollback without silently rewriting historical facts.
- Distinguish proposed, reviewed, rejected, and confirmed causal links if those states exist in the supplied design.

## Optional Android semantic retrieval

The target device discussed by the user is a POCO Pad with Snapdragon 7s Gen 2 and 8 GB RAM. This is a target constraint, not evidence of runtime performance.

Before implementing a model:
1. Verify the exact model repository, model revision, license, attribution requirements, tokenizer files, special tokens, preprocessing, maximum lengths, quantization method, and file checksums from primary sources.
2. Verify that the model genuinely supports Indonesian. Prefer published multilingual retrieval evaluation, but do not confuse benchmark performance with user-corpus performance.
3. Verify that the chosen artifact can actually run with the selected Android runtime and supported operators.
4. Do not assume a LiteRT export exists. Do not label a third-party ONNX conversion as official.
5. Do not commit large model weights. Implement a documented downloader with pinned revision and SHA-256 verification only after provenance is verified.
6. Keep the Android path CPU-first and optional. NNAPI/GPU acceleration is experimental until tested on the actual device.
7. Preserve a lexical fallback if model download, initialization, tokenization, inference, or reranking fails.
8. Benchmark latency, peak memory, thermal behavior, battery impact, and retrieval quality on the actual device before claiming it is production-ready.

A previously discussed candidate was a Jina-ColBERT-v2-derived ONNX artifact. Treat all prior claims about a particular derivative, quantization, benchmark, license, tokenizer marker IDs, and document limits as unverified until independently checked against the exact pinned artifacts. Do not silently substitute a different model.

## Testing and acceptance criteria

At minimum, add or update tests for:

- lexical retrieval baseline and stable ranking;
- RRF fusion and tie handling;
- hard canonical entity and country separation;
- parent/child geographic retrieval rules;
- same-place, different-episode isolation;
- event chronology and uncertainty;
- character knowledge isolation and provenance;
- character voice/register and language competence;
- narration versus spoken-dialogue parsing;
- causal-link state and rejection of unsupported causality;
- persistence round trips, schema migration, and rollback;
- missing/corrupt model fallback;
- model/tokenizer contract validation;
- lorebook SHA-256 unchanged before and after tests.

Use synthetic fixtures for unit tests where appropriate, but label them as synthetic. Do not claim real-corpus relevance or performance unless the actual lorebook has been evaluated with permission and without modifying it.

## Delivery requirements

When finished, provide:

1. A concise architecture diagram or data-flow description.
2. A list of files added, modified, and intentionally untouched.
3. Exact integration points in the host application.
4. API/type changes and migration steps.
5. Build and test commands, with actual pass/fail output.
6. Separate results for desktop/unit tests and real Android device tests.
7. Model source, pinned revision, SHA-256, license, and attribution, if a model is integrated.
8. Performance measurements and test-set methodology, if measured.
9. Known limitations and unimplemented items.
10. Rollback instructions.
11. Confirmation of the lorebook's before/after SHA-256, or a clear statement that the lorebook was not available and therefore could not be verified.

Never claim a build, test, benchmark, or device run succeeded unless it was actually executed.


## v4.4 implementation notes: host runtime lifecycle

Read `docs/ROLEPLAY_RUNTIME_INTEGRATION_V4.4.md` and the v4.4 section in `AGENT_UPGRADE_GUIDE.md` before host integration.

- Reuse `RoleplayMemoryEngine.ingest()` for exact, source-preserving user and assistant turns.
- Use stable source IDs and source revisions. Re-ingestion under the same ID replaces that source's derived segments.
- Use `removeSource(sourceId)` for edit/delete/rewind paths that remove the prior source. This must not delete unrelated records or episode identities.
- Persist only completed assistant output, never partial stream chunks.
- Keep new chat-derived memories as candidates until an explicit review workflow accepts them.
- Pass no inferred speaker, addressee, audience, witness, identity-recognition, or knowledge grants.
- Pass `storyTimeAnchor` only when the fictional scene date/time is explicit and authoritative. Never use the machine clock as story time.
- If legacy and v4 retrieval both run, inject only one memory block. Shadow mode is preferred until the human-labelled evaluation corpus demonstrates parity.
- Preserve recent chat as conversation context, not as a second retrieved-memory block.
- Preserve app-specific source differences during vendoring and document any unresolved drift.

## v4.2 implementation notes: scene-relative time and retrieval evaluation

The repository now contains a v4.2 scene-relative timeline implementation. Before integrating it into the host application:

1. Read docs/RELATIVE_STORY_TIME_V4.2.md and docs/RETRIEVAL_EVALUATION.md.
2. Supply storyTimeAnchor from the active fictional scene on every context-build request. Prefer an ISO YYYY-MM-DD date or a Unix-millisecond fictional timestamp plus an IANA timezone.
3. Never substitute message creation time, database recordedAt, Date.now(), or the computer's current date for the active scene clock.
4. Pass the active NPC IDs in perspectiveCharacterIds and enable strictKnowledge for NPC generation.
5. Store each event's numeric fictional startTime/endTime when possible. Preserve a source-backed timeLabel when numeric time is unavailable.
6. Do not treat an event as accepted or completed merely because a candidate extractor found a place and date. Preserve review state and event status.
7. Keep event access grants explicit. Being in the same current scene does not grant knowledge of a past event.
8. Inspect retrievalDiagnostics and use a human-labelled evaluation set before tuning ranking weights.

The default nearby timeline window is -2, -1, 0, +1, +2, +3 calendar days. Hosts may override it with timelineOffsets or disable it with includeTimelineContext=false. Explicit date references in the current query take precedence over the nearby window.

The host must pass a complete fictional date. If the scene clock lacks enough information to determine a month/year, leave the reference unresolved instead of consulting the real-world clock.
