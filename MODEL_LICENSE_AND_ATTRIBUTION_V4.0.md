# v4.0 Model, Provenance, and License

## Selected model

**Base model:** [Jina-ColBERT-v2](https://huggingface.co/jinaai/jina-colbert-v2) by Jina AI.  
**Android artifact:** [dwnmf/jina-colbert-v2-int8-onnx](https://huggingface.co/dwnmf/jina-colbert-v2-int8-onnx).  
**Runtime:** ONNX Runtime Android 1.32.0.  
**Primary language target:** Indonesian (`id`), with English and other multilingual content retained.

Jina's published model card reports Indonesian MIRACL nDCG@10 of 0.547 versus 0.272 for mDPR, and Indonesian mMARCO MRR@10 of 0.319 versus 0.149 for BM25. These are published benchmark results for the base model, not measurements on this project's roleplay lorebook. The same model card documents separate `encode_query` and `encode_document` paths and token-level MaxSim scoring. The model card lists 94 languages; Indonesian appears explicitly in its MIRACL and mMARCO result tables. This is evidence of Indonesian retrieval support, not a guarantee of perfect performance on colloquial roleplay text.

## Android artifact provenance

The selected ONNX file is a third-party dynamic weight-only INT8 derivative of Jina-ColBERT-v2, not an official Jina AI release. Its model card says the original upstream ONNX graph was quantized with ONNX Runtime's dynamic `QInt8` weight quantization; activations remain floating point.

Pinned artifact details:

- Repository: `dwnmf/jina-colbert-v2-int8-onnx`
- File: `model_int8.onnx`
- Size: 564,161,690 bytes
- SHA-256: `b4c0b1e2db67bdd70a8bffd6c2e5ac0435e48cb127644b20a78567ce92dc505a`
- Upstream base checkpoint revision: `4552c4dc1ffd7d7a635b6a41a1077fe9c9cdd974`
- Vector dimension: 128
- Query vector sequence: 32 tokens
- v4.0 mobile document encoder limit: 256 scored tokens per indexed source record

The derivative repository reports a one-sentence FP32-versus-INT8 token-vector cosine smoke check (mean 0.975, minimum 0.963). It explicitly says this is not a retrieval-quality evaluation. v4.0 therefore treats the INT8 artifact as an experimental optional retriever, not a proven quality-equivalent replacement for the full-precision model.

## License and permitted use

The base model and the quantized derivative declare **Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)**. The user has specified individual personal non-commercial use, which is the intended use configured by this package.

This is not a commercial-use license. Do not use this model or its derivative in a commercial product, paid service, revenue-generating deployment, or other use that fails the license's NonCommercial condition without obtaining separate permission from the relevant rights holder. Quantization does not remove the base model's license requirements.

When using or distributing model-related materials as allowed by the license, preserve attribution and identify the derivative modification. The application should keep the following attribution text in its model/about/license notices:

> Jina-ColBERT-v2 by Jina AI, based on `jinaai/jina-colbert-v2`. Android ONNX derivative: `dwnmf/jina-colbert-v2-int8-onnx`, dynamically quantized to INT8 weights. Licensed under CC BY-NC 4.0. Original model: https://huggingface.co/jinaai/jina-colbert-v2. Derivative artifact: https://huggingface.co/dwnmf/jina-colbert-v2-int8-onnx.

License text: https://creativecommons.org/licenses/by-nc/4.0/  
Original model card: https://huggingface.co/jinaai/jina-colbert-v2  
Derivative model card: https://huggingface.co/dwnmf/jina-colbert-v2-int8-onnx

This file records the project's configured understanding of the declared license. It is not legal advice.

## Tokenizer assets

The Android preprocessing recipe is pinned to upstream `artifact.metadata` commit `6392a2804e167294b5c977b3fddce4d0da0ac0c1`. It defines `[QueryMarker]`, `[DocumentMarker]`, a fixed 32-position query with `[MASK]` expansion and mask-token attention, a 300-token reference document limit, punctuation masking for document scoring, and 128-dimensional vectors. The v4.0 Android profile deliberately uses a 256-token document cap for lower index and runtime cost.

The downloader also pins and verifies `config.json`, `tokenizer.json`, `tokenizer_config.json`, and `special_tokens_map.json`. The tokenizer vocabulary and pipeline are part of the model contract. Do not substitute a tokenizer from a different revision or a generic Indonesian tokenizer.

## No model weights in the source ZIP

The 564 MB ONNX weights and tokenizer files are not bundled into the TypeScript source package. Use `scripts/download_jina_colbert_int8.py` to download and SHA-256 verify those assets into a local app-private model directory. The original lorebook is neither needed by nor modified by the downloader.
