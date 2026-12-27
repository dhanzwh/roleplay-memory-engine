# Release v4.0

## Semantic Retrieval Experiment

v4.0 adds an optional Android ColBERT retrieval lane using Jina-ColBERT-v2 and a third-party dynamic-INT8 ONNX derivative. Indonesian is explicitly represented in the base model's multilingual retrieval benchmarks. The model is configured for personal non-commercial use under CC BY-NC 4.0 with attribution.

### Highlights

- Pinned Jina model and quantized ONNX artifact with SHA-256 verification.
- Android ONNX Runtime Kotlin inference runner with CPU-first configuration.
- Model-specific tokenizer recipe pinned to Jina artifact metadata: `[QueryMarker]`, `[DocumentMarker]`, fixed 32-position `[MASK]` query expansion with mask-token attention, punctuation-aware document scoring, and a 256-token mobile cap versus the 300-token upstream document setting.
- TypeScript Android bridge adapter for document indexing, query inference, and context building.
- ColBERT late-interaction MaxSim retrieval with a bounded centroid shortlist.
- Contiguous INT8 token storage, float32 scales, and an RPMI binary sidecar.
- BM25F/RRF fallback when the model, tokenizer, or native bridge is unavailable.
- Hard permission, review-state, geography, and episode constraints before semantic scoring.
- Indonesian/English test harness and retrieval metrics.

### Verification status

- Strict TypeScript compilation: passed.
- Fourteen non-real-corpus test programs covering v3.1-v3.9 regression behavior and v4.0 semantic/index/bridge behavior: passed.
- Actual 564 MB model download, ONNX graph loading, Android/Kotlin Gradle build, tokenizer parity, and POCO Pad performance: not run in this source-only environment.
- Real lorebook integration: not run because the original lorebook file was not included in the uploaded v3.9 package.

The Kotlin runner and tokenizer contract are provided for integration into the user's actual Android application. The tokenizer recipe is model-specific, but a concrete tokenizer/JNI implementation is still a host-app integration task. The Kotlin runner has not been compiled as part of a real Android Gradle project in this release build.

The original lorebook remains untouched and is not included in this release package.
