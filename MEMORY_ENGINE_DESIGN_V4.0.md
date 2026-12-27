# Memory Engine Design v4.0: Semantic Retrieval Experiment

## Architectural position

v4.0 adds a model-backed semantic retrieval lane to the existing v3.9 memory intelligence engine. It does not replace BM25F, RRF, LambdaMART, entity resolution, narrative causality, character voice, episodic memory, temporal state, or knowledge isolation.

## Retrieval flow

1. The active roleplay query is preserved as received.
2. The Android tokenizer applies Jina's `[QueryMarker]` prompt and fixed `[MASK]` expansion, then the query encoder produces exactly 32 token positions and a mandatory reference scoring mask.
3. The canonical memory index computes the eligible source-memory IDs using review status, privacy, character perspective, and host filters.
4. BM25F retrieves lexical candidates using the same source-memory rules.
5. The semantic index filters its documents against the exact eligible-ID allowlist before any similarity score is computed.
6. Exact country IDs and optional episode IDs constrain the semantic candidates before centroid and MaxSim ranking.
7. Reciprocal Rank Fusion combines the already-filtered lexical and semantic rankings.
8. The existing context planner applies its remaining time, episode, causality, geography, duplicate, and token-budget rules.
9. If native inference fails, BM25F remains available and the context result contains an explicit fallback warning.

## Selected model

The base model is Jina-ColBERT-v2, a 560M-parameter multilingual late-interaction retriever with 128-dimensional output and an 8K backbone input context. The upstream model card lists 94 languages, includes Indonesian-specific retrieval benchmarks, and declares CC BY-NC 4.0. Its MIRACL Indonesian NDCG@10 is 0.547; its mMARCO Indonesian MRR@10 is 0.319. These are benchmark results from the model card, not measurements on the user's custom lorebook.

The Android artifact is a third-party dynamic weight-only INT8 ONNX derivative. It is about 564 MB and is not an official Jina release. Its public model card reports a single-sentence FP32/INT8 embedding similarity smoke test but no full retrieval-quality evaluation. The artifact is therefore optional and experimental until it is evaluated on the target roleplay corpus.

## Android runtime

The package includes an ONNX Runtime Kotlin runner that begins with CPU execution and a tokenizer interface that the host app must implement. The tokenizer recipe is pinned to the model's `[QueryMarker]` / `[DocumentMarker]` prompts, fixed 32-position `[MASK]` query expansion, punctuation-aware document scoring mask, and 300-token upstream document setting; this app intentionally uses a 256-token mobile document cap. ONNX Runtime documents an Android package, CPU as the default provider, and optional Android NNAPI/XNNPACK providers. The quantized model should start on CPU; device-specific accelerator tests come afterward.

The project does not yet contain a complete Android Gradle project or compiled tokenizer JNI module. The host integration must compile the Kotlin runner, implement `JinaTokenizerPort`, verify the three task tokens are registered single tokens, verify the downloaded graph's real tensor signatures, and perform a reference-parity test against Jina's `MultiVectorEncoder` API. HFTA is a useful Android Rust/JNI tokenizer reference, but its sample wrapper returns token IDs only and is not a complete Jina adapter.

## Compact token-vector storage

Each semantic document stores token vectors in one contiguous `Int8Array`, one `Float32Array` scale per token, and one 128-value `Float32Array` centroid. The token vector payload is one byte per dimension rather than a JavaScript number per dimension.

The preferred mobile persistence format is the RPMI binary sidecar:

- Four-byte `RPMI` magic marker.
- Binary schema version.
- UTF-8 JSON metadata header with model provenance and document IDs.
- Contiguous signed INT8 token vectors.
- Per-token little-endian float32 scales.
- Per-document little-endian float32 centroids.

Portable JSON persistence is also available, but the Android host should prefer the binary sidecar to reduce disk size, parsing overhead, and temporary memory expansion.

## Candidate shortlist and MaxSim

The current implementation performs a linear scan of eligible document centroids, keeps a bounded shortlist (default 64), and runs token-level MaxSim only on that shortlist. This is a coarse shortlist optimization, not a full PLAID/FastPLAID inverted index. At a few to tens of thousands of chunks it provides a bounded first experiment; larger corpora should benchmark approximate centroid indexing or a PLAID-style residual index before increasing the corpus size.

MaxSim uses the sum over query tokens of the maximum dot product against any scored document token. Query expansion positions stay active because the Jina metadata enables attention to MASK tokens; punctuation remains in document attention but is excluded from document scoring. Query/document scoring masks must come from the verified reference encoder and must never be guessed from the attention mask.

## Model licensing

Jina-ColBERT-v2 and the selected quantized derivative declare CC BY-NC 4.0. The configured use case is personal non-commercial use with attribution to Jina AI. The selected ONNX artifact is third-party and inherits the non-commercial restriction. The model weights are not included in the source package.

## Non-goals

- No new generative model is introduced.
- No cloud API is required for inference.
- No semantic similarity may grant character knowledge.
- No country or event identity is inferred solely from vector similarity.
- No model index is written into the original lorebook.
- No claim is made that the ONNX model has already been executed on the POCO Pad.
