"""One private recognizer per recording. Input is length-prefixed 16 kHz PCM."""
import os
import struct
import sys

runtime, directory, kind, lang = sys.argv[1:5]
sys.path.insert(0, runtime)
import numpy as np
from sherpa_onnx import OfflineRecognizer

args = dict(encoder=os.path.join(directory, "encoder.int8.onnx"),
            decoder=os.path.join(directory, "decoder.int8.onnx"),
            tokens=os.path.join(directory, "tokens.txt"),
            num_threads=min(4, os.cpu_count() or 1))
if kind == "parakeet":
    model = OfflineRecognizer.from_transducer(
        **args, joiner=os.path.join(directory, "joiner.int8.onnx"), model_type="nemo_transducer")
else:
    model = OfflineRecognizer.from_whisper(**args, language="" if lang == "auto" else lang)

if "--check" in sys.argv:
    sys.exit(0)


def decode(pcm):
    if not len(pcm) or np.max(np.abs(pcm)) < 0.006:
        return ""
    stream = model.create_stream()
    stream.accept_waveform(16000, pcm)
    model.decode_stream(stream)
    return " ".join(stream.result.text.split())


# Preview only the unfinished phrase. Prefer pauses to splitting words.
print("", flush=True)
samples = np.empty(0, np.float32)
done = ""
preview = ""
previous = 0
while True:
    header = sys.stdin.buffer.read(4)
    if len(header) != 4:
        break
    length, = struct.unpack("<I", header)
    if not length:
        if previous != len(samples):
            preview = decode(samples)
        print((done + preview).strip(), flush=True)
        break
    block = sys.stdin.buffer.read(length)
    if len(block) != length:
        break
    samples = np.concatenate((samples, np.frombuffer(block, "<i2").astype(np.float32) / 32768))
    if len(samples) >= 16000 * 12:
        start = 16000 * 7
        windows = samples[start:len(samples)//1600*1600].reshape(-1, 1600)
        cut = start + 1600 * int(np.argmin(np.mean(windows ** 2, axis=1))) + 800
        done += decode(samples[:cut]) + " "
        samples = samples[cut:]
        previous = 0
        preview = ""
    if len(samples) - previous >= (24000 if kind == "parakeet" else 40000):
        preview = decode(samples)
        previous = len(samples)
    print((done + preview).strip(), flush=True)
