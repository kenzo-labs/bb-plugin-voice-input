import { getDictationSettings } from "./dictation-settings.ts";
import { tinyStreamSession } from "./tiny-stream.ts";

const RATE = 16_000;

export function monitorSpeech(ctx: AudioContext, source: AudioNode, publish: (text: string) => void,
  capture?: { onFrame: () => void; track?: MediaStreamTrack }) {
  if (!capture && !getDictationSettings().fastFinish) return;
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  let stream: ReturnType<typeof tinyStreamSession> | undefined;
  let finishing = false;
  let paused = false;
  let stopped = false;
  let first = true;
  const prefix: Int16Array[] = [];
  let buffered = 0;

  // Capture before the settings RPC resolves. Never guess where to send speech.
  function activate() {
    const options = getDictationSettings().fastFinish;
    if (stopped || stream || !options) return;
    stream = tinyStreamSession(options.language, options.place, publish, options.terms, options.hostId);
    for (const frame of prefix) stream.push(frame);
    prefix.length = 0;
  }
  function pause() {
    if (paused) return;
    paused = true;
    processor.disconnect();
    source.disconnect(processor);
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    prefix.length = 0;
    if (!finishing) stream?.cancel();
    pause();
  }

  processor.onaudioprocess = ({ inputBuffer }) => {
    if (paused || capture?.track?.muted) return;
    const data = inputBuffer.getChannelData(0);
    const step = ctx.sampleRate / RATE;
    const frame = new Int16Array(Math.ceil(data.length / step));
    let index = 0;
    for (let i = 0; i < data.length; i += step) {
      let sum = 0;
      const end = Math.min(data.length, Math.max(Math.floor(i) + 1, Math.floor(i + step)));
      for (let j = Math.floor(i); j < end; j++) sum += data[j];
      frame[index++] = Math.round(Math.max(-1, Math.min(1, sum / (end - Math.floor(i)))) * 32767);
    }
    if (stream) stream.push(frame);
    else {
      buffered += frame.length;
      // The settings request times out after 2.5 seconds, even on a cold launch.
      if (buffered > RATE * 3) return stop();
      prefix.push(frame);
    }
    if (first) {
      first = false;
      capture?.onFrame();
    }
  };
  source.connect(processor);
  processor.connect(ctx.destination);
  activate();

  function finish() {
    if (stopped) return;
    finishing = true;
    return stream?.finish();
  }
  return Object.assign(stop, { activate, pause, finish, cancel: () => stream?.cancel() });
}
