/** v4.0 model manifest: pins the Indonesian-capable ColBERT model, Android artifact, tokenizer assets, and personal-use license requirements. */ // Explains why model identity and artifact checksums belong in code-reviewed configuration instead of being guessed at runtime.

export const JINA_COLBERT_V2_ANDROID = { // Defines the one verified v4.0 model target used by the Android downloader and integration guide.
  modelId: 'jinaai/jina-colbert-v2', // Identifies the original multilingual ColBERT model trained by Jina AI.
  artifactMetadataRevision: '6392a2804e167294b5c977b3fddce4d0da0ac0c1', // Pins the upstream artifact.metadata commit that declares the task markers, fixed query expansion, document cap, punctuation mask, and vector dimension.
  artifactMetadataUrl: 'https://huggingface.co/jinaai/jina-colbert-v2/blob/6392a2804e167294b5c977b3fddce4d0da0ac0c1/artifact.metadata', // Provides a reproducible reference for the exact model-specific tokenizer recipe.
  androidArtifactId: 'dwnmf/jina-colbert-v2-int8-onnx', // Identifies a third-party dynamic-INT8 ONNX derivative rather than claiming it is an official Jina release.
  artifactIsOfficialJinaRelease: false, // Makes the derivative's third-party provenance explicit for reviewers and future maintainers.
  artifactFile: 'model_int8.onnx', // Names the self-contained ONNX weights file expected by the Android runtime.
  artifactBytes: 564161690, // Pins the published artifact size so an incomplete or replaced download can be detected.
  artifactSha256: 'b4c0b1e2db67bdd70a8bffd6c2e5ac0435e48cb127644b20a78567ce92dc505a', // Verifies the exact quantized ONNX artifact before the app attempts to load it.
  artifactUrl: 'https://huggingface.co/dwnmf/jina-colbert-v2-int8-onnx/resolve/main/model_int8.onnx', // Provides the published model download location without bundling 564 MB of weights in this source ZIP.
  tokenizerRepo: 'dwnmf/jina-colbert-v2-int8-onnx', // Keeps tokenizer files aligned with the exact upstream checkpoint used by the ONNX derivative.
  tokenizerRevision: 'main', // Uses the derivative's published tokenizer assets while verifying every downloaded file by SHA-256.
  tokenizerFiles: { // Pins the small tokenizer/config files required to reproduce the model's input preparation.
    'config.json': 'be60be0e1395e40b2726212570fced67b599b41abb8ad27194fe1bbfc36f6029', // Verifies the model configuration copied from the upstream checkpoint.
    'tokenizer.json': '60aeacc24f3d75c34628dfee5b7fed4bcce9a55def52b49f62a0b09d65a44b0b', // Verifies the exact vocabulary and tokenizer pipeline.
    'tokenizer_config.json': '758ee60daee223039d1c04a38f595382b2d42cf63a27ad3ac88b3fa87a4f6029', // Verifies tokenizer behavior settings and special input conventions.
    'special_tokens_map.json': 'dd40018cab7225d09fe9dedadb9c70292ca1db91656772f886627857f86c1073' // Verifies the upstream special-token mapping used by the tokenizer.
  }, // Ends tokenizer asset manifest.
  vectorDimension: 128, // Uses the 128-dimensional token vectors emitted by the available INT8 ONNX derivative.
  maxQueryTokens: 32, // Matches Jina's artifact.metadata query_maxlen and the fixed query-expansion sequence used by its reference encoder.
  referenceDocumentTokens: 300, // Records the upstream artifact.metadata doc_maxlen so the Android implementation can be compared against the original recipe.
  recommendedDocumentTokens: 256, // Deliberately caps this mobile memory profile below the upstream 300-token recipe to reduce vector storage and indexing cost.
  maxModelDocumentTokens: 8192, // Records the backbone context limit, but does not override the much shorter ColBERT retrieval recipe above.
  queryMarker: '[QueryMarker]', // Prepends Jina's own query task marker; this marker is specified in the upstream artifact.metadata file.
  documentMarker: '[DocumentMarker]', // Prepends Jina's own document task marker; query and document prompts must never be interchanged.
  queryExpansionToken: '[MASK]', // Uses the tokenizer's registered MASK token to expand short queries to the fixed 32-token sequence.
  queryExpansionStrategy: 'fixed', // Truncates long queries and pads short queries to exactly 32 positions like the published Jina recipe.
  attendToMaskTokens: true, // Keeps query-expansion MASK positions active in the attention/scoring path as specified by artifact.metadata.
  maskPunctuation: true, // Excludes punctuation from document MaxSim scoring while retaining it in transformer attention for context.
  language: 'multilingual', // Identifies this as a multilingual model instead of an Indonesian-only model.
  IndonesianLanguageCode: 'id', // Records Indonesian as a benchmarked language for evaluation and diagnostics.
  license: 'CC-BY-NC-4.0', // Records the non-commercial Creative Commons license inherited by the quantized derivative.
  usage: 'personal-non-commercial', // Restricts this project configuration to the user's stated individual non-commercial use.
  attribution: 'Jina AI, Jina-ColBERT-v2', // States the attribution that must accompany the original model when it is used or shared.
  androidRuntime: 'onnxruntime-android', // Selects the official ONNX Runtime Android Java/Kotlin binding for local inference.
  androidRuntimeVersion: '1.32.0', // Pins the Android dependency version selected for the integration guide.
  defaultExecutionProvider: 'CPU', // Starts with CPU inference because ONNX Runtime recommends CPU first for quantized models.
  fallbackExecutionProviders: ['XNNPACK', 'NNAPI'] as const, // Lists Android accelerators to test only after the model works correctly on CPU.
  queryEncodingApi: 'MultiVectorEncoder.encode_query', // Requires query-side preprocessing to match the model's documented asymmetric query encoder.
  documentEncodingApi: 'MultiVectorEncoder.encode_document', // Requires document-side preprocessing to match the model's separate document encoder.
  indexFormatVersion: 1 // Versions the derived semantic index independently from campaign-memory snapshots.
} as const; // Freezes the manifest so runtime callers cannot silently mutate pinned model facts.

export type JinaColbertModelManifest = typeof JINA_COLBERT_V2_ANDROID; // Exposes the exact literal model-manifest type to download and runtime adapters.

export function assertPersonalNonCommercialUse(useCase: 'personal-non-commercial' | 'commercial'): void { // Makes the intended CC-BY-NC-4.0 usage boundary explicit at integration time.
  if (useCase !== JINA_COLBERT_V2_ANDROID.usage) throw new Error('Jina-ColBERT-v2 is configured under CC-BY-NC-4.0; this package only permits personal non-commercial use.'); // Refuses a commercial setting instead of silently treating the license as unrestricted.
} // Ends assertPersonalNonCommercialUse.
