"""Transcribe recordings locally with Whisper; nothing leaves this computer.

    python scripts/transcribe.py <file> [<file> ...]

Prints one JSON object per file. Needs faster-whisper, its large-v3 model
already downloaded, and ffmpeg.
"""
import ctypes
import json
import os
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

# Vocabulary the notes are likely to use; it also nudges dialect toward
# written German instead of nonsense.
PROMPT = (
    "Sprachnotiz zum Krafttraining, manchmal im Dialekt. Dips, Klimmzüge, Liegestütze, L-Sit, Handstand, "
    "Bulgarian Split Squats, Seitheben, Sätze, Wiederholungen, Muskelkater, Ellbogen, Handgelenk, Schulter."
)


def decode(path):
    # ffmpeg rather than faster-whisper's own decoder, which depends on a
    # matching PyAV version.
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", path, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def gpu_usable():
    # Checked first: Whisper only notices a missing library after loading the
    # whole 3 GB model.
    try:
        ctypes.CDLL("cublas64_12.dll" if os.name == "nt" else "libcublas.so.12")
        return True
    except OSError:
        return False


def transcribe(device, compute_type, recordings):
    # Half the processor at most, so the computer stays usable meanwhile.
    threads = max(1, (os.cpu_count() or 2) // 2)
    model = WhisperModel("large-v3", device=device, compute_type=compute_type, cpu_threads=threads, local_files_only=True)
    results = []
    for path, audio in recordings:
        segments, _ = model.transcribe(audio, language="de", vad_filter=True, initial_prompt=PROMPT)
        text = " ".join(segment.text.strip() for segment in segments)
        results.append({"file": path, "seconds": round(len(audio) / 16000, 1), "text": text})
    return results


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    recordings = [(path, decode(path)) for path in sys.argv[1:]]
    device = ("cuda", "int8_float16") if gpu_usable() else ("cpu", "int8")
    for result in transcribe(*device, recordings):
        print(json.dumps(result, ensure_ascii=False))


main()
