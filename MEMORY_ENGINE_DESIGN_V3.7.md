# v3.7 Memory Engine Design — Lightweight Intelligence Without a Large Model

## 1. Design objective

v3.7 provides a persistent memory layer for a roleplay application using deterministic TypeScript logic, explicit metadata, the existing local search engine, and bounded comparison algorithms. It does not call a generative model to decide whether a memory is true, important, public, witnessed, or safe to reveal.

The goal is reliable memory handling, not pretending that a small rules engine has human-level language understanding. When the evidence is missing or ambiguous, the engine reports that uncertainty and asks the host application to supply authoritative context.

## 2. The five-layer memory model

1. **Immutable source layer:** the original lorebook and original chat messages remain exact, read-only source material. v3.7 never rewrites them.
2. **Memory record layer:** each source message or lorebook chunk can produce one or more structured `MemoryRecord` objects. Each record retains the exact source text, segment text, offsets, source ID, revision, time, and provenance.
3. **Awareness layer:** `MemoryAwarenessFrame` records only what can be grounded from parser output and host-supplied scene metadata. Speaker, addressee, audience, recognition, and scene presence are independent fields.
4. **Review and consolidation layer:** candidate memories can be accepted, disputed, rejected, or archived. Exact duplicates can share one display representative while every source remains retained. Near duplicates are review suggestions only.
5. **Derived retrieval layer:** `IncrementalMemoryIndex` maps reviewed memory records to the existing `LorebookSearch` chunk format and updates only records whose fingerprints changed. The search index is derived and can be rebuilt from the authoritative record ledger.

## 3. Intelligence is represented as separate dimensions

Never collapse these dimensions into one generic confidence or relevance score:

- **Importance:** how useful a record may be for future continuity or retrieval.
- **Confidence/evidence:** how strongly the record is supported by its source and validation status.
- **Review status:** whether the host has accepted, disputed, rejected, archived, or still needs to review the record.
- **Visibility/access:** which characters are allowed to retrieve the record.
- **Temporal validity:** when the information was true in the fictional world, separate from when the app recorded it.
- **Perspective:** which character's memory, belief, or knowledge is represented.

High importance does not prove a fact. High confidence does not grant access. Mentioning a person does not mean the active NPC recognizes them. Being present in a scene does not prove that they heard every line.

## 4. Ingestion flow

For each stable host message ID:

1. Preserve the original message exactly.
2. Use the existing roleplay parser to split actions, dialogue, and narration for retrieval and memory metadata only.
3. Attach speaker, addressee, scene, time, location, entity IDs, recognition IDs, and audience only when the host can resolve them.
4. Classify the segment as a conservative local hint such as action, plan, preference, correction, relationship, observation, or unknown.
5. Create source-backed candidate records. Chat and assistant memories default to `candidate`; curated lorebook records can be accepted as canon when imported under the host's explicit policy.
6. Replace only the records belonging to that source ID and index only additions, updates, and removals.

Do not treat classification as truth validation. For example, a sentence containing `mau` or `akan` may be a plan candidate, but the world state must not change until the host records a completed event.

## 5. Access-control rules

The memory index is not an authorization system by itself. It delegates to the existing `RoleplayKnowledgeGraph` when supplied and otherwise applies explicit access-envelope checks in strict mode.

- Supply the complete set of speaker/perspective IDs for the response being generated.
- Fail closed when strict mode has no perspective ID or no explicit access evidence.
- Do not grant access from scene presence, entity mentions, name matching, or retrieval score.
- Keep the `contextPlanner.ts` accepted-memory lifecycle filter enabled. Normal NPC prompts must not include candidate, disputed, rejected, or archived chat memories.
- Run the existing knowledge permission gate before reranking, pseudo-relevance feedback, or prompt assembly. Ranking cannot grant access.
- For mixed audiences, split messages or memory segments and assign separate explicit access envelopes.

## 6. Consolidation policy

Consolidation is intentionally lossless:

- Exact duplicate candidates are grouped only when their content and relevant temporal, entity, speaker, review, and access dimensions match.
- Every original record and source reference remains in the authoritative ledger.
- A similar sentence is not necessarily the same event or fact. Near-duplicate detection produces a review suggestion and never merges records automatically.
- The comparison budget is bounded. Large campaigns should run consolidation as a maintenance task rather than on every response.
- The engine does not create lossy summaries. Prompt rendering wraps exact source text with labels and provenance.

## 7. Incremental index and storage

The record ledger is authoritative; postings and fingerprints are derived. Use stable source IDs and revisions. A source edit must replace the old segments for that source, not append a second copy. A source deletion should remove its derived records explicitly.

Persist the memory ledger and index manifest separately from the lorebook. On load, rebuild or restore the derived index only after verifying its manifest against the authoritative records. The FNV-1a fingerprint in this module is a non-cryptographic change detector, not a tamper-proof hash. Use a cryptographic hash in the host application if integrity verification is required.

## 8. Context integration choices

**Recommended: shared index.** Wrap the same `LorebookSearch` instance used by `planContext()`. This allows lorebook and accepted memory records to use one existing retrieval and budget pipeline. Do not also append `RoleplayMemoryEngine.buildContext()` in this mode, or the same records can be duplicated and counted twice.

**Alternative: separate memory index.** Use a standalone `RoleplayMemoryEngine` and call `buildContext()` with the actual target tokenizer. The host must budget this block alongside the lorebook and transcript itself.

## 9. Resource profile

The core adds no network calls, embedding service, GPU requirement, or large model dependency. Its local work consists of:

- existing lexical retrieval/tokenization;
- regular-expression cue recognition;
- exact alias lookup through an optional curated identity registry;
- deterministic importance scoring;
- bounded token-set comparison for possible duplicates;
- source fingerprint comparison and incremental index updates.

Memory and index sizes still grow with the campaign. The app should schedule snapshotting, source pruning according to its retention policy, and bounded consolidation. Profile the user's real corpus and campaign before choosing batch sizes or memory limits.

## 10. What the engine deliberately does not infer

Without explicit host metadata, v3.7 does not guess:

- who is speaking when a message contains multiple NPCs;
- who a line is addressed to;
- which NPC heard or read a private line;
- whether a character recognizes a person just because their name appears;
- whether a planned action was completed;
- whether a claim is objectively true;
- whether two similar descriptions refer to the same event or object;
- whether an NPC is allowed to know a fact.

Ambiguity is a valid output. The host application should resolve it using its scene state, speaker resolver, knowledge graph, entity registry, temporal world state, and fact reconciliation systems.

## 11. Integration order

1. Initialize the existing lorebook search index and knowledge graph.
2. Wrap the same search index with `IncrementalMemoryIndex` and create `RoleplayMemoryEngine`.
3. Import pre-split lorebook chunks once under an explicit canon/review policy, unless those chunks are already in the shared index.
4. Ingest each user/assistant message with a stable ID and the host's resolved metadata.
5. Keep chat-derived memories as candidates until explicitly reviewed.
6. Record witnesses, recipients, recognition, event completion, and temporal transitions through their existing authoritative engines.
7. Use `planContext()` with every active NPC perspective and strict knowledge isolation.
8. Save `RoleplayMemoryEngine.toJSON()` alongside the campaign save, outside the original lorebook.
9. On restore, verify/rebuild the derived index before allowing prompt retrieval.
10. Run the integration checklist in `AGENT_INTEGRATION_V3.7.md` against the actual app and original lorebook.
