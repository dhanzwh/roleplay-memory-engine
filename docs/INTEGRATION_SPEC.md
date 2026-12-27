# Integration Specification and Project Baseline

This document records the project's intended behavior and the constraints currently known from the project handoff. It is not proof that implementation code exists.

## 1. Scope

The engine is intended to provide long-term memory and continuity for an AI roleplay application with a large Indonesian/English lorebook and a large model context window. It should improve retrieval precision, episodic continuity, character-specific knowledge, and voice consistency without requiring the original lorebook to be rewritten.

## 2. Data layers

Keep these concerns separate:

| Layer | Responsibility | Mutable? |
|---|---|---:|
| Original lorebook | User-authored source of truth | **No** |
| Parsed document view | Read-only parsed representation | Rebuildable |
| Lexical index | BM25/BM25F fields and postings | Yes |
| Entity/alias registry | Canonical identities and aliases | Yes, versioned |
| Episodic store | Events, visits, participants, time, place | Yes, provenance-aware |
| Knowledge store | Facts available to each character | Yes, provenance-aware |
| Causal graph | Reviewed causal relationships | Yes, review state |
| Semantic index | Token vectors and model metadata | Rebuildable |
| Runtime cache | Temporary query and ranking data | Yes |

Derived layers must be reconstructible from the immutable source plus explicit user-approved memory updates, as applicable.

## 3. Retrieval pipeline

Recommended conceptual flow:

```text
User turn
  -> parse narration / dialogue / explicit facts
  -> identify entities, time, place, episode and speaker
  -> apply hard eligibility constraints
  -> lexical candidate retrieval (BM25/BM25F)
  -> optional semantic candidate retrieval / ColBERT MaxSim
  -> rank fusion (e.g. RRF)
  -> provenance + contradiction + knowledge checks
  -> context budget selection
  -> roleplay model
  -> output voice / continuity validation
  -> approved memory updates
```

The actual application may require a different insertion point. The coding agent must inspect the host app before choosing one.

### Hard filters versus ranking

Hard filters determine whether a memory is eligible at all. Ranking determines which eligible memory is most useful.

Examples of hard filters:
- canonical entity identity;
- country identity;
- character knowledge access;
- episode identity where a query requires a specific visit;
- temporal constraints where the query explicitly narrows time.

A semantic score must never resurrect a candidate rejected by a hard filter.

## 4. Episodic identity

A physical place and a visit to that place are different concepts.

Example:
- `placeId = place:uluwatu-six-senses-villa`
- `episodeId = episode:honeymoon-uluwatu`
- `episodeId = episode:dhanendra-sixth-birthday-uluwatu`

Both episodes can reference the same place, but facts from one visit must not be silently merged into the other. Retrieval should use the episode identity when the question refers to a particular occasion.

## 5. Geographic identity

Canonical country IDs must remain distinct:
- Sweden: `country:SE`
- Switzerland: `country:CH`

Expected alias behavior:
- Swedish / Swedia -> Sweden (`country:SE`)
- Swiss -> Switzerland (`country:CH`)

Never use approximate lexical similarity as permission to swap country identity.

Hierarchical geographic retrieval is allowed only through explicit parent/child relationships in the location registry. For example, a query about Bali may retrieve a registered child location in Uluwatu. It must not invent a specific visit or event merely because the place is geographically related.

## 6. Character knowledge model

Character knowledge is not the same as global story knowledge.

A memory should carry enough provenance to answer:
- who knows this fact;
- how they learned it;
- when they learned it;
- which source/event established it;
- whether it is confirmed, inferred, uncertain, or disputed.

Possible acquisition modes include witnessed, heard, read, told, and inferred. Use the actual host schema if one already exists; do not introduce incompatible duplicate concepts.

## 7. Voice and relationship model

Voice is contextual. A character's relationship to the addressee, their rank, setting, personality, and language competence may all affect word choice.

Known continuity facts that must be preserved:

| Person | Relationship / rule |
|---|---|
| Dhanu | User/player character in the supplied roleplay examples |
| Dhanu's biological parents | Unnamed; referred to as Bapak and Ibu |
| Hermawan | Nadia's father; Dhanu's father-in-law |
| Mami Citra | Hermawan's wife; Nadia's mother |
| Nadia | Hermawan and Mami Citra's daughter |
| Satria Dirgantara | Dhanu's friend, CLO, right-hand man, and Siska's older brother; not Dhanu's biological brother |
| Siska | Satria's younger sister and Dhanu's college friend |
| Pak Ujang | Sundanese; Indonesian and Sundanese speaker, not a Javanese speaker |

Address/register constraints:
- Dhanu may call Hermawan `Papah Hermawan` or `Papah`.
- Nadia and Mami Citra also call Hermawan `Papah`.
- Satria, as Hermawan's subordinate, calls him `Pak Hermawan`, not `Papah`.
- Satria must speak respectfully to Dhanu, who is his CEO. Do not use `gue/lu` when Satria addresses Dhanu.
- `Mas Satria` is an acceptable possible address, but `Mas` alone is not proof of a biological relationship.
- Pak Ujang must not suddenly speak fluent Javanese because the scene is in Yogyakarta. He may mix Indonesian and Sundanese.
- Do not invent detailed voice profiles for characters without curated source data.

These facts are project fixtures, not permission to invent additional biography.

## 8. Causal and temporal reasoning

Chronological order does not establish causation. A causal edge should have:
- source and target event IDs;
- provenance or supporting evidence;
- a state such as proposed/reviewed/accepted/rejected if supported by the implementation;
- a way to correct or roll back the relationship.

The system must not turn "B happened after A" into "A caused B" without evidence.

## 9. Optional ColBERT-style semantic retrieval on Android

The target device discussed in the project is a POCO Pad using Snapdragon 7s Gen 2 and 8 GB RAM. This is a design target only. No device benchmark is established by this specification.

Intended responsibilities:
- document encoding and index creation can be performed off-device if needed;
- query encoding and token-level late interaction may run on Android if the model/runtime fit;
- lexical retrieval remains available as a fallback;
- semantic results remain subject to all hard identity and knowledge filters.

A previously discussed Jina-ColBERT-v2 candidate and third-party ONNX derivative require fresh verification. The agent must not assume the exact artifact, quantization, license, tokenizer marker IDs, mask handling, input lengths, or Indonesian score from this document. Pin and verify the exact model files and metadata before implementation. Do not call a third-party conversion an official model export.

No weights should be committed to this repository. Use a pinned downloader with checksums only after verification.

## 10. Evaluation

Build a labelled retrieval evaluation set with:
- relevant and irrelevant candidate memories;
- hard-negative pairs (e.g. Sweden vs Switzerland);
- same-place/different-episode pairs;
- character knowledge leakage traps;
- narration/dialogue parsing examples;
- slang, spelling variation, and Indonesian-English code-switching.

Report at least Recall@k, MRR, and nDCG@k where labels support them. Compare lexical-only against hybrid retrieval on the same fixed queries. Keep a held-out set to reduce tuning leakage.

Synthetic tests prove behavior on fixtures only. They do not establish performance on the user's original lorebook.

## 11. Current known verification gaps

At the time this scaffold was created:
- The GitHub repository was empty.
- No TypeScript engine source files were present in this repository.
- No Kotlin Android runner or tokenizer adapter was present in this repository.
- No model weights were present in this repository.
- No host application source tree was attached to this repository.
- No real lorebook was available in this repository.
- No compilation, unit test, Android runtime, device benchmark, or real-corpus evaluation has been run from this repository.

The agent must replace these statements with verified facts as files are added and tests are executed. Do not treat previous conversation summaries as source code or test evidence.

## 12. Suggested repository layout

Adapt to the host app's conventions rather than forcing this layout:

```text
/
  README.md
  AGENT_TASK.md
  docs/
    INTEGRATION_SPEC.md
    ARCHITECTURE.md
    MODEL_PROVENANCE.md
    TESTING.md
  src/
    retrieval/
    entities/
    episodes/
    knowledge/
    causality/
    voice/
    persistence/
    integration/
  android/
    ...
  tests/
    unit/
    integration/
    fixtures/
  scripts/
    ...
```

Do not create empty source modules just to make this tree look complete. Add code only when it has a real implementation and tests.
