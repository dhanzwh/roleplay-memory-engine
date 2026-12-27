# v4.0 Android On-Device Setup

## Target

v4.0 selects Jina-ColBERT-v2's third-party dynamic-INT8 ONNX derivative for local Android inference. Indonesian is explicitly represented in the base model's published multilingual retrieval benchmarks. The model is multilingual, not Indonesian-only.

The source package includes a Kotlin ONNX runner and a tokenizer interface. It does **not** include the 564 MB model weights, an Android Gradle project, or a completed tokenizer implementation. The host app's Android integration must supply those pieces and run the device validation checklist below.

## Assets

Run the downloader on a PC or on a supported Python environment to populate the model directory. It verifies the ONNX weights and every tokenizer/configuration file against pinned SHA-256 hashes before publishing each file.

```bash
python scripts/download_jina_colbert_int8.py --output models/jina-colbert-v2-int8-onnx  # Downloads and verifies the external ONNX model and tokenizer assets into a separate model directory.
```

The ONNX file is about 564 MB; `tokenizer.json` is about 17.1 MB. Plan additional disk space for the ONNX Runtime Android package and the derived semantic index. The model is intentionally absent from this source ZIP.

## Gradle dependency

The Android host app can add the official ONNX Runtime Android artifact. Start with CPU execution for this dynamic-INT8 model.

```kotlin
dependencies { // Declares native Android inference dependencies in the host application's app module.
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0") // Adds the ONNX Runtime Android Java/Kotlin API used by JinaColbertOnnxRunner.
} // Ends the app dependency block.
```

ONNX Runtime documents CPU as the default provider on all targets and recommends starting quantized models on CPU; Android NNAPI and XNNPACK are available but their performance depends on the model and device. Do not enable an accelerator until it passes correctness and performance tests on the target tablet.

## Exact Jina tokenizer recipe (do not replace with generic BERT preprocessing)

`android/TokenizerContract.kt` defines `JinaTokenizerPort` and `JinaColbertV2TokenizerRecipe`. The recipe is copied from the upstream Jina checkpoint's `artifact.metadata`: `query_token_id=[QueryMarker]`, `doc_token_id=[DocumentMarker]`, `query_maxlen=32`, `attend_to_mask_tokens=true`, `doc_maxlen=300`, `mask_punctuation=true`, and `dim=128`. The metadata source is pinned to [Jina-ColBERT-v2 artifact.metadata commit `6392a2804e167294b5c977b3fddce4d0da0ac0c1`](https://huggingface.co/jinaai/jina-colbert-v2/blob/6392a2804e167294b5c977b3fddce4d0da0ac0c1/artifact.metadata); the official [Sentence Transformers multi-vector documentation](https://sbert.net/docs/multi_vector_encoder/usage/custom_models.html) explains how these fields map to task prompts, fixed query expansion, and token scoring masks.

The Android tokenizer must implement these exact model-specific rules:

- `encodeQuery()` prepends the dedicated `[QueryMarker]` token, uses the tokenizer's registered `[MASK]` token to apply fixed query expansion to exactly 32 positions, and keeps the query-expansion positions active because `attend_to_mask_tokens=true`.
- `encodeDocument()` prepends the dedicated `[DocumentMarker]` token and follows Jina's document-side tokenization path. The upstream retrieval recipe allows 300 document tokens; this mobile profile intentionally caps each indexed record at 256 scored tokens to reduce vector storage and MaxSim work.
- `mask_punctuation=true` means punctuation token vectors are excluded from document MaxSim scoring. Do not remove punctuation from the input text or the transformer attention mask; punctuation can still provide context to neighboring tokens.
- Both paths must return exact token IDs, an attention mask, and a separate MaxSim scoring mask aligned with the ONNX output sequence. Do not assume that the attention mask and scoring mask are interchangeable.
- Implement `validateModelTokens()` so `[QueryMarker]`, `[DocumentMarker]`, and `[MASK]` are confirmed as dedicated single-token IDs. A marker split into ordinary subword pieces is a tokenizer mismatch and the Kotlin runner must refuse inference.
- Normalize each projected token vector to unit length before dot-product MaxSim. Do not normalize the entire document as one pooled vector.

The query and document paths are asymmetric. Never use the query marker for a document or the document marker for a query. The Kotlin runner now rejects query input that does not produce exactly 32 positions and rejects document input that exceeds the configured 256-token mobile cap.

[HFTA](https://github.com/jawrainey/hfta) is a community Rust/JNI reference for running Hugging Face `tokenizer.json` assets on Android. Its current sample Kotlin wrapper returns token IDs only, so the host must extend the JNI result to provide the full tokenization information needed to build attention and scoring masks. HFTA is a tokenizer integration reference, not a completed Jina tokenizer adapter. The Android host must still compare token IDs, masks, and final token vectors against the reference `MultiVectorEncoder.encode_query()` and `encode_document()` paths before enabling semantic retrieval by default.

## Native model runner

`android/JinaColbertOnnxRunner.kt` loads the verified ONNX file, inspects input/output names, validates a `[1, sequence, 128]` token-vector output, and returns the tokenizer's scoring mask alongside the vectors. It starts with CPU settings and a small intra-op thread count.

The exact exported graph's input names and output shape have not been runtime-verified in this source-only build. If `load()` rejects an input name or output shape, inspect the actual downloaded ONNX graph and update `JinaOnnxRunnerConfig` only after confirming which output is the projected 128-dimensional token-vector tensor. Do not accept a hidden-state tensor or silently skip a projection layer.

## TypeScript bridge contract

The host app must implement `AndroidColbertBridge` in `androidSemanticBridge.ts` by forwarding calls to `JinaColbertOnnxRunner` and its verified `JinaTokenizerPort` implementation. Return plain JSON-compatible arrays and the exact scoring masks.

The adapter intentionally rejects a query result that omits its scoring mask. Treating padding as meaningful query content can distort MaxSim ranking.

## Index build and persistence

1. Create a `RoleplayMemoryEngine` and `SemanticRetrievalIndex`.
2. For each source memory that needs semantic vectors, call `engine.getSemanticTextForMemory(memoryId)` and encode that exact derived string with the document encoder.
3. Call `engine.createSemanticDocumentPayload(memoryId, vectors, scoringMask)` to attach the authoritative memory ID, exact country IDs, location, episode, and source revision.
4. Insert the resulting document into `SemanticRetrievalIndex`.
5. Persist `adapter.exportBinaryIndex()` as an app-private `.rpmi` sidecar. Do not place it inside the original lorebook or campaign snapshot.
6. On a later launch, load the `.rpmi` bytes and restore with `AndroidColbertSemanticAdapter.restore(...)`.
7. Re-encode only changed source records. The existing source revision and incremental index reports help identify changed records.

The binary semantic sidecar stores one byte per quantized vector component plus float32 token scales and centroids. This avoids representing INT8 values as JavaScript number arrays in the resident index and avoids JSON decimal expansion in the preferred mobile file format.

## Android validation checklist

Before turning semantic retrieval on by default, the host app must:

- Verify every downloaded asset hash.
- Load the ONNX graph on the target Android ABI using ONNX Runtime 1.32.0.
- Record the actual model input names, output names, and output tensor shape.
- Implement query/document tokenization and compare token IDs, masks, and token vectors against the reference `MultiVectorEncoder` on a fixed bilingual test set.
- Include Indonesian queries with colloquial and formal paraphrases, Indonesian-English mixed queries, and English queries against Indonesian memories.
- Compare INT8 vectors and retrieval rankings against the original FP32 reference on the same query/document cases.
- Test Sweden/Switzerland, repeated visits to one venue, family roles, and per-NPC private-memory filtering.
- Measure cold load time, warm query latency, peak RAM, file size, battery drain, and device temperature on the POCO Pad Snapdragon 7s Gen 2.
- Start with CPU. Only test XNNPACK or NNAPI as optional accelerators after the CPU baseline works.
- Keep BM25F/RRF fallback enabled if the model, tokenizer, or native bridge fails.

No latency, thermal, battery, or actual POCO Pad model-load measurement is claimed by this source package. The Kotlin source is an integration component and must be built within the actual Android app project.
