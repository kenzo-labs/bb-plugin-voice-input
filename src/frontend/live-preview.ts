// A rolling 12 s window bounds both memory and inference time. The full
// MediaRecorder recording remains the only source for the final draft.
const RATE = 16_000;
const LIMIT = RATE * 12;

function encode(samples: Int16Array) {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function monitorSpeech(ctx: AudioContext, source: AudioNode, publish: (text: string) => void) {
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const buffer = new Int16Array(LIMIT);
  let cursor = 0;
  let length = 0;
  let fresh = 0;
  let voiced = false;
  let pending: AbortController | null = null;
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    pending?.abort();
    processor.onaudioprocess = null;
    processor.disconnect();
    source.disconnect(processor);
  }

  async function recognize() {
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 12_000);
    try {
      const samples = length < LIMIT ? buffer.subarray(0, length) : writeWindow();
      const response = await fetch("/api/v1/plugins/kenzo-voice/rpc/previewSpeech", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pcm: encode(samples) }), signal: request.signal,
      });
      if (!response.ok) return;
      const body = await response.json();
      const text = (body.result ?? body).text;
      if (stopped || request.signal.aborted) return;
      if (text === null) stop();
      else if (typeof text === "string" && text.trim()) publish(text.trim());
    } catch {
      // Preview is optional. Losing it must never interrupt the final recording.
    } finally {
      clearTimeout(timeout);
      pending = null;
    }
  }

  function writeWindow() {
    const samples = new Int16Array(LIMIT);
    samples.set(buffer.subarray(cursor));
    samples.set(buffer.subarray(0, cursor), LIMIT - cursor);
    return samples;
  }

  processor.onaudioprocess = ({ inputBuffer }) => {
    const data = inputBuffer.getChannelData(0);
    const step = ctx.sampleRate / RATE;
    let power = 0;
    for (let i = 0; i < data.length; i++) power += data[i] * data[i];
    if (power / data.length > 0.00004) voiced = true;
    for (let i = 0; i < data.length; i += step) {
      let sum = 0;
      const end = Math.min(data.length, Math.max(Math.floor(i) + 1, Math.floor(i + step)));
      for (let j = Math.floor(i); j < end; j++) sum += data[j];
      buffer[cursor] = Math.round(Math.max(-1, Math.min(1, sum / (end - Math.floor(i)))) * 32767);
      cursor = (cursor + 1) % LIMIT;
      length = Math.min(length + 1, LIMIT);
      fresh++;
    }
    if (fresh >= 1.6 * RATE && voiced && !pending) {
      fresh = 0;
      voiced = false;
      void recognize();
    }
  };
  source.connect(processor);
  processor.connect(ctx.destination);
  return stop;
}
