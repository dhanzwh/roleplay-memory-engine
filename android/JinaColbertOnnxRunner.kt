package com.roleplaymemory.semantic // Keeps the ONNX runner alongside the tokenizer port and isolates Android-specific dependencies.

import ai.onnxruntime.OnnxTensor // Imports the typed tensor wrapper used to pass token IDs and attention masks into ONNX Runtime.
import ai.onnxruntime.OrtEnvironment // Imports the native ONNX Runtime environment shared by the model session.
import ai.onnxruntime.OrtSession // Imports the Android/JVM session used for local model inference.
import ai.onnxruntime.TensorInfo // Imports output tensor metadata so the runner can validate the model's actual output shape.
import java.nio.LongBuffer // Supplies the int64 tensor data format expected by the BERT-style token ID inputs.

/** Names and dimensions are configurable because exported ONNX graphs may use different output names even when they implement the same model. */ // Avoids hard-coding an output tensor name that has not been validated against the downloaded ONNX file.
data class JinaOnnxRunnerConfig( // Defines the runtime tensor names and CPU resource limit for the Android model session.
    val inputIdsName: String = "input_ids", // Uses the common Hugging Face ONNX input name unless the verified model graph reports another name.
    val attentionMaskName: String = "attention_mask", // Uses the standard attention-mask input name unless the verified graph reports another name.
    val outputName: String? = null, // Allows the host to select a confirmed token-vector output when the graph exports more than one tensor.
    val vectorDimension: Int = 128, // Enforces Jina-ColBERT-v2's configured 128-dimensional token vectors for this INT8 artifact.
    val intraOpThreads: Int = 2 // Limits CPU parallelism initially to reduce contention with the roleplay app and Android background tasks.
) // Ends JinaOnnxRunnerConfig.

/** Minimal local Android inference runner; CPU is the baseline for this dynamic-INT8 model until device benchmarks justify an accelerator. */ // Documents that this implementation provides ONNX inference, not a prebuilt tokenizer or an unverified GPU path.
class JinaColbertOnnxRunner private constructor( // Restricts construction so the session is always created with validated configuration.
    private val environment: OrtEnvironment, // Owns the shared ONNX Runtime environment used to allocate tensors.
    private val session: OrtSession, // Holds the loaded local model session for repeated query/document inference.
    private val config: JinaOnnxRunnerConfig // Stores the tensor names and output shape contract selected by the host.
) : AutoCloseable { // Makes it explicit that the app must close the native session when its model service shuts down.

    companion object { // Groups the factory that opens the verified local ONNX file.
        fun load(modelPath: String, config: JinaOnnxRunnerConfig = JinaOnnxRunnerConfig()): JinaColbertOnnxRunner { // Loads an already-downloaded and SHA-256-verified model file from local app storage.
            require(config.vectorDimension == 128) { "This v4.0 artifact is configured for 128-dimensional Jina-ColBERT-v2 vectors." } // Rejects unsupported vector dimensions before allocating model resources.
            require(config.intraOpThreads > 0) { "intraOpThreads must be a positive integer." } // Prevents invalid CPU thread settings from reaching native ONNX Runtime.
            val environment = OrtEnvironment.getEnvironment() // Obtains the process-level ONNX Runtime environment for Android inference.
            val options = OrtSession.SessionOptions() // Creates model-session options without enabling an accelerator that has not been tested on the target tablet.
            options.setIntraOpNumThreads(config.intraOpThreads) // Sets a conservative CPU thread count so model inference does not monopolize the tablet.
            options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT) // Enables ONNX graph optimizations supported by the installed runtime.
            val session = environment.createSession(modelPath, options) // Loads the compressed ONNX model from disk into the local Android process.
            require(config.inputIdsName in session.inputNames) { "ONNX input '${config.inputIdsName}' was not found; inspect the exported graph and update JinaOnnxRunnerConfig." } // Fails with an actionable message if the assumed token-ID input name is incorrect.
            require(config.attentionMaskName in session.inputNames) { "ONNX input '${config.attentionMaskName}' was not found; inspect the exported graph and update JinaOnnxRunnerConfig." } // Fails instead of silently omitting the model's attention mask.
            if (config.outputName != null) require(config.outputName in session.outputNames) { "ONNX output '${config.outputName}' was not found; inspect the exported graph and set the verified token-vector output name." } // Validates any explicitly selected vector output before the first query.
            return JinaColbertOnnxRunner(environment, session, config) // Returns a ready runner only after the expected input and optional output names are verified.
        } // Ends load.
    } // Ends companion object.

    fun encodeQuery(text: String, tokenizer: JinaTokenizerPort): JinaTokenVectors { // Executes the query-specific tokenizer path and then runs the model locally.
        require(text.isNotBlank()) { "A semantic query cannot be blank." } // Avoids expensive model execution for empty or whitespace-only query strings.
        require(tokenizer.validateModelTokens()) { "Jina tokenizer markers or MASK token do not match the pinned model recipe." } // Fails closed if the tokenizer cannot reproduce the three dedicated Jina task tokens.
        val tokenized = tokenizer.encodeQuery(text, JinaColbertV2TokenizerRecipe.QUERY_MAX_TOKENS) // Applies Jina's marker-prefixed fixed-32 query recipe before running the ONNX graph.
        require(tokenized.inputIds.size == JinaColbertV2TokenizerRecipe.QUERY_MAX_TOKENS) { "Jina query preprocessing must produce exactly 32 token positions, including the [MASK] expansion positions." } // Rejects generic variable-length query tokenization that would not match the checkpoint's fixed query recipe.
        require(tokenized.attentionMask.size == tokenized.inputIds.size && tokenized.scoringMask.size == tokenized.inputIds.size) { "Jina query masks must align with all 32 expanded query positions." } // Prevents attention or MaxSim mask drift after query expansion.
        return run(tokenized) // Runs only after the tokenizer has satisfied Jina's fixed-length query contract.
    } // Ends encodeQuery.

    fun encodeDocument(text: String, tokenizer: JinaTokenizerPort): JinaTokenVectors { // Executes the document-specific tokenizer path for offline indexing or incremental memory updates.
        require(text.isNotBlank()) { "A semantic document cannot be blank." } // Avoids storing a meaningless document vector for an empty source memory.
        require(tokenizer.validateModelTokens()) { "Jina tokenizer markers or MASK token do not match the pinned model recipe." } // Prevents indexing documents with a tokenizer whose task markers were split or replaced.
        val tokenized = tokenizer.encodeDocument(text, JinaColbertV2TokenizerRecipe.MOBILE_DOCUMENT_MAX_TOKENS) // Applies Jina's document marker and the deliberately shorter mobile token budget.
        require(tokenized.inputIds.size <= JinaColbertV2TokenizerRecipe.MOBILE_DOCUMENT_MAX_TOKENS) { "Jina mobile document preprocessing exceeded the 256-token app limit." } // Prevents a tokenizer from silently building an oversized Android multivector index.
        require(tokenized.attentionMask.size == tokenized.inputIds.size && tokenized.scoringMask.size == tokenized.inputIds.size) { "Jina document masks must align with every model input position." } // Ensures punctuation and padding masks stay aligned with the document vectors.
        return run(tokenized) // Runs the verified marker-prefixed and bounded document sequence.
    } // Ends encodeDocument.

    private fun run(input: JinaTokenizedInput): JinaTokenVectors { // Runs the ONNX graph and extracts the model's token-level 128-dimensional vectors.
        require(input.inputIds.isNotEmpty()) { "Tokenizer returned no input IDs." } // Rejects a broken tokenizer adapter before allocating native tensors.
        require(input.inputIds.size == input.attentionMask.size) { "inputIds and attentionMask lengths must match." } // Keeps the two model inputs aligned token by token.
        require(input.inputIds.size == input.scoringMask.size) { "Tokenizer scoringMask must align with the ONNX output token sequence." } // Prevents MaxSim from scoring the wrong output positions.
        val idTensor = OnnxTensor.createTensor(environment, LongBuffer.wrap(input.inputIds), longArrayOf(1L, input.inputIds.size.toLong())) // Creates the batch-one int64 token-ID tensor.
        val maskTensor = OnnxTensor.createTensor(environment, LongBuffer.wrap(input.attentionMask), longArrayOf(1L, input.attentionMask.size.toLong())) // Creates the batch-one int64 attention-mask tensor.
        try { // Ensures every native tensor and output result is closed even when inference or validation fails.
            val inputs = mutableMapOf<String, OnnxTensor>() // Creates the named input map required by the ONNX Runtime Java API.
            inputs[config.inputIdsName] = idTensor // Binds tokenizer IDs to the exact input name verified when the session loaded.
            inputs[config.attentionMaskName] = maskTensor // Binds the attention mask to the exact input name verified when the session loaded.
            val outputName = config.outputName ?: session.outputNames.singleOrNull() ?: throw IllegalStateException("The ONNX graph has multiple outputs; set outputName to the verified token-vector output.") // Selects the only output automatically or requires an explicit choice when the graph is ambiguous.
            session.run(inputs).use { result -> // Runs local inference and automatically releases the native result container after extraction.
                val outputValue = result.get(outputName).orElseThrow { IllegalStateException("ONNX output '$outputName' was not returned by the model session.") } // Retrieves the selected model output without assuming output ordering.
                require(outputValue is OnnxTensor) { "Selected ONNX output '$outputName' is not a tensor." } // Rejects unsupported output containers before attempting float-vector extraction.
                val outputTensor = outputValue as OnnxTensor // Narrows the validated output to a tensor so its metadata and float buffer are accessible.
                val tensorInfo = outputTensor.info as TensorInfo // Reads the actual runtime tensor shape rather than trusting a stale model card.
                val shape = tensorInfo.shape // Captures batch, sequence, and feature dimensions for explicit validation.
                require(shape.size == 3 && shape[0] == 1L && shape[1] == input.inputIds.size.toLong() && shape[2] == config.vectorDimension.toLong()) { "Expected output shape [1, sequence, ${config.vectorDimension}], received ${shape.contentToString()}; inspect the ONNX export before integration." } // Requires one 128-dimensional vector per input token and rejects hidden-state outputs that still need a projection layer.
                val buffer = outputTensor.floatBuffer // Obtains the contiguous floating-point token-vector data returned by the dynamic-INT8 weight model.
                val vectors = Array(input.inputIds.size) { tokenIndex -> FloatArray(config.vectorDimension) { dimension -> buffer.get(tokenIndex * config.vectorDimension + dimension) } } // Copies the model result into independent token vectors in sequence order.
                return JinaTokenVectors(vectors, input.scoringMask.copyOf()) // Returns the raw vectors and exact token-scoring mask for the shared TypeScript semantic index.
            } // Ends output-result lifetime.
        } finally { // Releases input tensor memory regardless of successful inference or thrown validation errors.
            idTensor.close() // Frees the native token-ID tensor after the ONNX run is complete.
            maskTensor.close() // Frees the native attention-mask tensor after the ONNX run is complete.
        } // Ends native input cleanup.
    } // Ends run.

    override fun close() { // Releases the native ONNX session when the app is done with this model instance.
        session.close() // Frees model weights and native session resources rather than keeping them alive for the whole app lifetime.
    } // Ends close.
} // Ends JinaColbertOnnxRunner.
