# AI Coding-Agent Integration Guide: v4.0 Semantic Retrieval

## Goal

Integrate Jina-ColBERT-v2 as an optional local semantic retriever on Android while retaining BM25F/RRF, LambdaMART, episodic memory, temporal reasoning, character voice, geography, and knowledge isolation.

The model is multilingual and has explicit Indonesian retrieval benchmark results. The Android weights are a third-party dynamic-INT8 ONNX derivative under CC BY-NC 4.0. This configuration is for personal non-commercial use only and requires attribution to Jina AI. See `MODEL_LICENSE_AND_ATTRIBUTION_V4.0.md` before packaging the model with an app.

## Files added

- `semanticModelConfig.ts`: pinned model, tokenizer, artifact checksum, license, and runtime configuration.
- `semanticRetrieval.ts`: contiguous INT8 token-vector storage, compact binary sidecar, centroid shortlist, and MaxSim ranking.
- `semanticFusion.ts`: reciprocal-rank fusion of lexical and semantic results.
- `semanticEvaluation.ts`: retrieval metrics and episode-grouped evaluation splits.
- `androidSemanticBridge.ts`: validated TypeScript contract between Android inference and the memory engine.
- `android/TokenizerContract.kt`: required tokenizer interface for asymmetric query/document preprocessing.
- `android/JinaColbertOnnxRunner.kt`: CPU-first ONNX Runtime Android runner.
- `scripts/download_jina_colbert_int8.py`: SHA-256 verified download of model and tokenizer assets.

## Required host integration order

1. Download the model assets into app-private storage and verify the pinned hashes.
2. Add ONNX Runtime Android 1.32.0 to the Android app.
3. Implement `JinaTokenizerPort` using the pinned tokenizer files and verify exact query/document preprocessing against Jina's reference encoder.
4. Load the ONNX session and confirm actual tensor names and output shape on device.
5. Expose `AndroidColbertBridge` methods to the TypeScript runtime.
6. Create a `SemanticRetrievalIndex` and `AndroidColbertSemanticAdapter`.
7. Index current source records sequentially, then persist the `.rpmi` binary sidecar.
8. For each roleplay turn, call the adapter's `buildContext()` rather than directly injecting unfiltered semantic hits.
9. Re-index only memory records reported as added or updated by the source-memory engine.

## Required integration example

Every line below has an explanatory comment so another coding agent can follow both the action and the reason for it.

```ts
const engine = new RoleplayMemoryEngine(); // Creates the main memory engine that owns source records, knowledge permissions, geography, and context planning.
const semanticIndex = new SemanticRetrievalIndex(); // Creates a separate derived vector index instead of modifying the lorebook or campaign save.
const nativeBridge = createVerifiedAndroidColbertBridge(); // Connects TypeScript to the host app's Kotlin runner and the parity-tested Jina tokenizer implementation.
const adapter = new AndroidColbertSemanticAdapter(engine, semanticIndex, nativeBridge); // Keeps native model inference behind the tested app-facing adapter.
const indexingReport = await adapter.indexMemories(changedMemoryIds); // Encodes changed source memories sequentially to avoid concurrent model loads and mobile memory spikes.
const indexBytes = adapter.exportBinaryIndex(); // Exports compact packed INT8 vectors and float32 scales as the app-private RPMI sidecar.
await appPrivateFiles.writeBytes("roleplay-semantic.rpmi", indexBytes); // Persists only the derived semantic index and leaves the original lorebook file untouched.
const result = await adapter.buildContext(userMessage, { strictKnowledge: true, perspectiveCharacterIds: [activeNpcId], tokenBudget: 12000 }); // Encodes the current query and lets the canonical engine apply privacy, geography, time, episode, and prompt-budget constraints.
await sendToRoleplayModel({ userMessage, memoryBlock: result.memoryBlock }); // Sends the user turn with only the context block produced by the authorized planner.
```

The example's `createVerifiedAndroidColbertBridge()` and `appPrivateFiles` names are host-app functions, not exports from this library. The coding agent must implement them in the actual Android application.

## Indexing one memory

`engine.getSemanticTextForMemory(memoryId)` returns the exact derived title/text/tag string used for semantic indexing. Pass that exact string into `bridge.encodeDocument()`. Then call `engine.createSemanticDocumentPayload(memoryId, vectors, scoringMask)` and insert `payload.document` into `SemanticRetrievalIndex`.

Do not call the tokenizer on a rewritten, paraphrased, normalized, or translated lorebook passage. Semantic text is a derived encoder input; the original record text remains the source of truth.

The current mobile index accepts up to 256 scored document vectors per source memory. The native tokenizer must reject overflow or the app must use the existing memory chunking strategy to create smaller source-backed records before indexing. Do not silently truncate important event details.

## Query and context building

Use `adapter.buildContext(query, options, awareness)`. The adapter obtains query vectors through the native bridge, validates vector dimensions and the query scoring mask, and calls the existing `RoleplayMemoryEngine.buildContext()` with the optional semantic index and query vectors.

If model loading, tokenization, or native inference fails, the adapter calls the same context planner without semantic vectors and appends an explicit BM25F fallback warning. Do not catch the warning and pretend ColBERT succeeded.

## Hard constraints that must never be bypassed

- The memory index creates the authoritative eligible-record ID set before semantic candidate scoring.
- Strict NPC retrieval without a perspective character fails closed.
- Rejected, disputed, archived, and candidate records remain excluded by the existing review-state policy unless the caller explicitly requests an audit view.
- Explicit country queries require exact country metadata in semantic results. Sweden must not receive Switzerland passages or unanchored semantic passages.
- Event IDs remain separate even when two events share the same venue.
- Semantic similarity is not evidence that two visits, people, places, or facts are identical.
- BM25F remains available when semantic assets or inference are unavailable.
- Do not insert semantic vectors into the original lorebook, rewrite source passages, or place the vector sidecar in the campaign JSON.

## Tokenizer correctness

Jina's reference API uses separate `MultiVectorEncoder.encode_query()` and `encode_document()` paths. The pinned upstream `artifact.metadata` recipe requires `[QueryMarker]` for queries, `[DocumentMarker]` for documents, fixed query expansion to 32 `[MASK]` positions with `attend_to_mask_tokens=true`, a 300-token reference document limit, punctuation masking for document scoring, and 128-dimensional output vectors. This package uses a deliberate 256-token mobile document limit to reduce index size; compare Android output against the same 256-token setting in the reference encoder when validating the mobile profile.

`JinaTokenizerPort` is an interface contract, not a completed tokenizer implementation. The Android host can use Hugging Face Tokenizers through a Rust/JNI integration such as [HFTA](https://github.com/jawrainey/hfta), but HFTA's sample wrapper returns token IDs only and must be extended to return the aligned attention/scoring masks. Implement `JinaTokenizerPort.validateModelTokens()` and verify that all three marker tokens are registered as dedicated single-token IDs before either query inference or document indexing. Punctuation remains in transformer attention but is excluded from document MaxSim scoring. Compare token IDs, masks, and final vectors against the reference encoder before enabling retrieval by default; a generic `tokenizer.json` call is not proof of Jina query/document parity.

## Model/index compatibility

`SemanticIndexSnapshot` and RPMI binary snapshots pin the base model ID, ONNX derivative SHA-256, vector dimension, and index schema. Do not load an index whose provenance differs from the current model manifest. Rebuild the derived semantic index when the model checkpoint, tokenizer, projection, dimension, or scoring-mask logic changes.

## Testing expectations

Run `npx tsc --noEmit` or the repository's strict `tsc` build, then execute every `.test.ts` and regression program. The Android module must also be compiled and instrumented in the real app Gradle project. The source-only TypeScript suite cannot prove Android ABI compatibility, ONNX graph validity, tokenizer parity, or device performance.

Before accepting the release, run a labelled Indonesian/English roleplay test corpus with paraphrases, country hard negatives, duplicate-vs-separate episodes, family/professional relationships, and NPC knowledge restrictions. Split train/validation/test by episode groups so paraphrases from one event do not leak across partitions.
