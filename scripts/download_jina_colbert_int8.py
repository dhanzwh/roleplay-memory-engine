#!/usr/bin/env python3  # Allows the downloader to run directly with Python 3 when the script has executable permission.
"""Download and SHA-256 verify the pinned non-commercial Jina-ColBERT-v2 Android model assets."""  # Documents that this script fetches derived model assets only and never modifies the original lorebook.

import argparse  # Parses the destination directory supplied by the user or integration agent.  
import hashlib  # Verifies downloaded model and tokenizer files against the published checksums.
import os  # Atomically replaces partial downloads after verification succeeds.
from pathlib import Path  # Creates platform-independent model asset paths.
from urllib.request import Request, urlopen  # Downloads pinned model assets directly from Hugging Face without third-party Python packages.

REPO = "dwnmf/jina-colbert-v2-int8-onnx"  # Pins the third-party ONNX derivative repository rather than the original 2.24 GB FP32 external-data export.
REVISION = "main"  # Uses the published artifact revision while SHA-256 verification rejects unexpected file changes.
BASE_URL = f"https://huggingface.co/{REPO}/resolve/{REVISION}/"  # Builds the Hugging Face asset URL shared by the model and tokenizer files.
ASSETS = {  # Defines each required asset and its independently published SHA-256 digest.
    "model_int8.onnx": "b4c0b1e2db67bdd70a8bffd6c2e5ac0435e48cb127644b20a78567ce92dc505a",  # Pins the 564 MB dynamic-INT8 ONNX weights file.
    "config.json": "be60be0e1395e40b2726212570fced67b599b41abb8ad27194fe1bbfc36f6029",  # Pins the exact model configuration copied from the upstream Jina checkpoint.
    "tokenizer.json": "60aeacc24f3d75c34628dfee5b7fed4bcce9a55def52b49f62a0b09d65a44b0b",  # Pins the full tokenizer vocabulary and normalization pipeline.
    "tokenizer_config.json": "758ee60daee223039d1c04a38f595382b2d42cf63a27ad3ac88b3fa87a4f6029",  # Pins tokenizer settings needed for matching reference preprocessing.
    "special_tokens_map.json": "dd40018cab7225d09fe9dedadb9c70292ca1db91656772f886627857f86c1073"  # Pins the exact special-token mapping for the selected checkpoint.
}  # Ends the verified asset manifest.


def sha256_file(path: Path) -> str:  # Computes a cryptographic checksum after the file has been downloaded or found in cache.
    digest = hashlib.sha256()  # Creates a new SHA-256 accumulator for this asset.
    with path.open("rb") as handle:  # Reads the asset in binary mode so every original byte participates in the checksum.
        for block in iter(lambda: handle.read(1024 * 1024), b""):  # Processes one MiB at a time to avoid loading the 564 MB model into RAM.
            digest.update(block)  # Adds the next block to the running checksum.
    return digest.hexdigest()  # Returns the lowercase hexadecimal SHA-256 value.


def download_asset(name: str, expected_hash: str, destination: Path) -> None:  # Downloads one pinned model asset and verifies it before exposing it at its final path.
    final_path = destination / name  # Defines the verified output path for this asset.
    temporary_path = destination / f"{name}.part"  # Uses a temporary suffix so an interrupted download is never mistaken for a complete model.
    if final_path.exists() and sha256_file(final_path) == expected_hash:  # Reuses a cached file only when its full contents match the pinned checksum.
        print(f"Verified cache: {name}")  # Reports that the asset was already present and passed integrity verification.
        return  # Avoids downloading an identical verified file again.
    request = Request(BASE_URL + name, headers={"User-Agent": "roleplay-memory-v4-downloader"})  # Creates a direct model-asset request with a descriptive user agent.
    with urlopen(request, timeout=60) as response, temporary_path.open("wb") as output:  # Streams the remote response into a temporary file with a bounded connection timeout.
        while True:  # Reads until the remote server returns an empty block at end-of-file.
            block = response.read(1024 * 1024)  # Reads one MiB to keep peak downloader memory small.
            if not block:  # Detects the end of the HTTP response body.
                break  # Stops the streaming loop after the final byte is written.
            output.write(block)  # Writes the next byte block to the temporary file.
    actual_hash = sha256_file(temporary_path)  # Verifies the completed download before replacing any existing final file.
    if actual_hash != expected_hash:  # Detects truncated, corrupted, or unexpectedly replaced artifacts.
        temporary_path.unlink(missing_ok=True)  # Deletes the untrusted partial file so it cannot be loaded by the Android app.
        raise RuntimeError(f"SHA-256 mismatch for {name}: expected {expected_hash}, received {actual_hash}")  # Stops installation when artifact integrity cannot be established.
    os.replace(temporary_path, final_path)  # Atomically publishes the verified asset at its final destination path.
    print(f"Downloaded and verified: {name}")  # Reports success only after checksum verification and atomic replacement.


def main() -> None:  # Runs the downloader using the requested model directory.
    parser = argparse.ArgumentParser(description="Download the pinned Jina-ColBERT-v2 INT8 ONNX Android assets.")  # Creates a concise command-line interface for the app integrator.
    parser.add_argument("--output", default="models/jina-colbert-v2-int8-onnx", help="Directory where the ONNX model and tokenizer files will be stored.")  # Allows the user to choose internal app storage or another local model cache.
    arguments = parser.parse_args()  # Reads command-line settings supplied by the user.
    destination = Path(arguments.output).expanduser().resolve()  # Normalizes the destination to an absolute local path.
    destination.mkdir(parents=True, exist_ok=True)  # Creates the model cache directory without touching any lorebook or campaign source files.
    for name, expected_hash in ASSETS.items():  # Processes the ONNX weights and all required tokenizer/configuration assets in a fixed order.
        download_asset(name, expected_hash, destination)  # Downloads or reuses each asset only after verifying its pinned checksum.
    print(f"All {len(ASSETS)} Jina-ColBERT-v2 assets are verified in {destination}")  # Reports completion only after every required asset passed integrity checks.


if __name__ == "__main__":  # Runs main only when the file is invoked as a script rather than imported as a helper module.
    main()  # Starts the verified download workflow.
