import { getDictationSettings } from "./dictation-settings.ts";
import { tinyStreamSession } from "./tiny-stream.ts";

const RATE = 16_000;

export function monitorSpeech(ctx: AudioContext, source: AudioNode, publish: (text: string) => void) {
  const options = getDictationSettings().fastFinish;
  if (!options) return;
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const stream = tinyStreamSession(options.language, options.place, publish, options.terms, options.hostId);
  let finishing = false;
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    if (!finishing) stream.cancel();
    processor.onaudioprocess = null;
    processor.disconnect();
    source.disconnect(processor);
  }

  processor.onaudioprocess = ({ inputBuffer }) => {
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
    stream.push(frame);
  };
  source.connect(processor);
  processor.connect(ctx.destination);

  function finish() {
    if (stopped) return;
    finishing = true;
    return stream.finish();
  }
  return Object.assign(stop, { finish, cancel: stream.cancel });
}
