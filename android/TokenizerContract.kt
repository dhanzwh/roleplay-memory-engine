package com.roleplaymemory.semantic // Keeps the Jina tokenizer contract in the Android semantic-retrieval package.

/** Holds the exact task-specific preprocessing settings declared by Jina-ColBERT-v2 artifact.metadata. */ // Prevents an Android tokenizer implementation from guessing generic BERT or PyLate settings.
object JinaColbertV2TokenizerRecipe { // Centralizes model-specific preprocessing so query and document code use one reviewed source of truth.
    const val QUERY_MARKER = "[QueryMarker]" // Prefixes query text with the exact task marker registered by the upstream Jina checkpoint.
    const val DOCUMENT_MARKER = "[DocumentMarker]" // Prefixes document text with the distinct task marker registered by the upstream Jina checkpoint.
    const val QUERY_EXPANSION_TOKEN = "[MASK]" // Uses the tokenizer's actual MASK token to pad short queries for ColBERT late interaction.
    const val QUERY_MAX_TOKENS = 32 // Requires the final expanded query sequence to contain exactly 32 token positions.
    const val REFERENCE_DOCUMENT_MAX_TOKENS = 300 // Records Jina's upstream doc_maxlen so parity tests can compare against the original recipe.
    const val MOBILE_DOCUMENT_MAX_TOKENS = 256 // Uses a shorter app-specific document cap to reduce Android storage and indexing work.
    const val ATTEND_TO_MASK_TOKENS = true // Keeps query-expansion MASK positions active because the model metadata explicitly enables them.
    const val MASK_PUNCTUATION_IN_DOCUMENT_SCORING = true // Excludes punctuation token vectors from document MaxSim while leaving them in transformer attention.
} // Ends JinaColbertV2TokenizerRecipe.

/** One tokenized request created by an implementation that matches Jina's exact query/document recipe. */ // Explains that input IDs and both masks must be generated from the pinned tokenizer assets rather than guessed.
data class JinaTokenizedInput( // Groups the ONNX input tensors and MaxSim token-selection decisions for one text.
    val inputIds: LongArray, // Contains marker-prefixed tokenizer IDs, including query MASK expansion or document truncation as appropriate.
    val attentionMask: LongArray, // Keeps real text and query-expansion MASK positions active while marking only actual padding as inactive.
    val scoringMask: BooleanArray // Includes reference-scored query positions and excludes document padding and punctuation positions from MaxSim.
) // Ends JinaTokenizedInput.

/** Query and document inputs are asymmetric; matching the reference encoder requires distinct markers, limits, and masks. */ // Stops the host from treating ColBERT as one generic text-to-vector model.
interface JinaTokenizerPort { // Defines the JNI/HF-tokenizers adapter that the Android application must implement using the pinned tokenizer.json.
    fun validateModelTokens(): Boolean // Must confirm all three marker strings resolve to their registered single-token IDs before inference is allowed.
    fun encodeQuery(text: String, maxTokens: Int = JinaColbertV2TokenizerRecipe.QUERY_MAX_TOKENS): JinaTokenizedInput // Must prepend QUERY_MARKER, apply fixed [MASK] expansion to 32 positions, and reproduce the reference scoring mask.
    fun encodeDocument(text: String, maxTokens: Int = JinaColbertV2TokenizerRecipe.MOBILE_DOCUMENT_MAX_TOKENS): JinaTokenizedInput // Must prepend DOCUMENT_MARKER, truncate to the configured mobile limit, and exclude punctuation from document MaxSim scoring.
} // Ends JinaTokenizerPort.

/** Returned vectors are raw model outputs; the TypeScript semantic index applies normalization checks and INT8 document compression. */ // Keeps native inference separate from semantic-index storage and MaxSim fusion.
data class JinaTokenVectors( // Carries token-level embeddings and the exact token-selection mask into the retrieval index.
    val vectors: Array<FloatArray>, // Contains one projected 128-dimensional token vector for each ONNX output position.
    val scoringMask: BooleanArray // Retains the reference encoder's scoring mask so padding and punctuation cannot affect MaxSim.
) // Ends JinaTokenVectors.
