[← Troubleshooting](troubleshooting.md) · [Back to README](../README.md) · [API Reference →](api.md)

# Architecture

The plugin runs in three runtimes: on the BB server, on the recognition machine and in the browser. Layer and dependency rules for developers are described in [.ai-factory/ARCHITECTURE.md](../.ai-factory/ARCHITECTURE.md).

## Overview Diagram

```mermaid
flowchart LR
  user([BB user])
  subgraph browser["Browser"]
    app["app.tsx + src/frontend/"]
  end
  subgraph server["BB server"]
    srv["server.ts"]
    catalog[("Env Catalog")]
  end
  subgraph host["Recognition machine"]
    hst["host.ts"]
    daemon["python/voiced.py"]
    files[("config, secrets, recordings, history")]
  end
  cloud["Groq / OpenAI / Google"]

  user --> app
  app -- "plugin RPC" --> srv
  srv -- "host.call" --> hst
  srv -- "key from the catalog" --> catalog
  srv -. "cloud with a catalog key" .-> cloud
  hst -- "JSON over a Unix socket" --> daemon
  hst --> files
  hst -- "HTTPS" --> cloud
```

## Parts and Their Roles

| Part | Runtime | Role |
|------|---------|------|
| `server.ts` | BB server | settings-page RPC, the `kenzo-voice` AI service, the `bb kenzo-voice` commands, settings storage, config delivery to machines, cloud recognition with a key from Env Catalog |
| `host.ts` | recognition machine | engine installation, keys, recognition, `improveText`, history, models on disk |
| `app.tsx` | browser | settings page, the Improve button and `Mod+Shift+U`, starting the recording lifecycle |
| `src/frontend/` | browser | hotkeys, the single recording session on the page, inserting text into the composer |
| `src/pipeline.ts` | server and machine | shared cloud recognition and text processing code |
| `python/voiced.py`, `python/engines.py` | recognition machine | daemon that keeps the Whisper or GigaAM model in memory |

## Directory Structure

```text
bb-plugin-voice-input/
├── server.ts, host.ts, app.tsx   # three entry points, listed in package.json → bb
├── src/
│   ├── contract.ts               # Zod config schema and the machine RPC contract
│   ├── settings-store.ts         # settings and their defaults
│   ├── pipeline.ts               # pipeline: cloud, vocabulary, cleanup, AI pass
│   ├── cloud.ts, ai-pass.ts      # HTTP calls to providers
│   ├── vocabulary.ts, term-repair.ts, cleanup*.ts, ai-pass-guard.ts  # text processing without network
│   ├── daemon.ts, setup.ts, download.ts, model-store.ts, paths.ts, secret-store.ts  # machine only
│   ├── i18n/                     # interface dictionaries, 8 languages
│   └── frontend/                 # browser only
├── components/ui/, lib/, hooks/  # interface components and utilities
├── python/                       # engines and daemon; embedded into src/embedded-assets.generated.ts
├── scripts/embed-assets.mjs      # embeds python/ before the build
├── skills/voice-input/           # the plugin skill for BB agents
└── tests/                        # node:test tests
```

## From Recording to Draft

1. The browser starts recording on the microphone button or the hotkey and remembers the composer where it started.
2. The browser streams 16 kHz PCM to one decoder in the browser, on BB or on an enrolled machine. Live words appear at the captured selection.
3. The worker flushes its pending words on stop. The browser applies vocabulary and cleanup to the transcript. The send action submits the original composer once. The draft action leaves it editable. Cancel restores the original content.

### Server warm-up

When warm-up is enabled on the server or selected machine and the verified assets are cached, the plugin loads one unused decoder for the configured language and term preferences. Warming never downloads assets. A recording takes exclusive ownership of the decoder, even if it is still starting. Parallel recordings get separate workers. After the last recording finishes or is cancelled, the used decoder is discarded and a fresh one loads in the background. Switching to device mode releases the idle decoder. A failed warm-up leaves normal on-demand loading available.

An enrolled host runs the same decoder pool inside the plugin host worker. The server refreshes the selected machine’s warm configuration every two minutes. Switching hosts releases the previous spare when reachable. Worker shutdown disposes remaining sessions. The browser selects a language from `src/speech-packs.ts`, which pins SHA-256 digests and sizes. Shared assets are reused across packages.

### Server dictation transport

A recording opens a same-origin WebSocket at `/api/v1/plugins/kenzo-voice/http/tiny-stream` with BB's default authentication. The server allocates the session ID internally. After the transport acknowledges with `ready`, the browser sends binary mono PCM16 frames as they arrive, including the prefix buffered during connection. The server serializes decoder calls, emits changed previews and flushes once on `finish`. Only the final response can authorize delivery. The socket closes on completion or cancellation. A machine session pins its host ID at start. The BB server joins any queued PCM frames in order before each machine RPC, up to 96,000 bytes.

If the upgrade fails or takes over 1.8 seconds, the browser uses the existing ordered `tinyStream` RPC for the recording. A disconnect after the handshake interrupts dictation without replay or automatic submission. Device mode never opens the audio socket.

## File transcription

BB voice service requests use a separate path. For a cloud engine with an Env Catalog key and no environment override, the server runs `src/pipeline.ts`. Otherwise the recognition machine runs `transcribeDirect`, applies the file engine's processing and manages file history.

## Local Daemon

Loading a model cold takes tens of seconds, so recognition is done by a daemon rather than a one-off process:

- each engine has its own daemon and its own socket `voiced-<engine>.sock` with mode `0600`;
- the protocol is one JSON line per request and one JSON line per response (`transcribe`, `ping`, `shutdown`);
- each connection is served in a separate thread, so `ping` answers immediately while recognitions run one at a time under a shared lock;
- the machine starts the daemon on the first request and waits up to 20 seconds for it to answer;
- switching the engine or the Whisper model stops stale daemons.

## Key Decisions

| Decision | Why |
|----------|-----|
| Settings in the plugin KV store, not in BB's declarative settings | BB renders declarative settings above the plugin page, and the form was duplicated |
| Keys stored on the recognition machine, not in the pushed config | recognition runs on the machine, and the config is a separate channel without secrets |
| Cloud on the server when the key comes from Env Catalog | dictation should not depend on whether the machine is online |
| Trying several AI service registration variants (`src/ai-service-compat.ts`) | SDK versions declare `kinds` differently |

## See Also

- [API Reference](api.md) — RPC methods and the voice service
- [Configuration](configuration.md) — where data is stored
- [Development and Testing](development.md) — building and verifying changes

### Dictation model registry

`src/model-hub.ts` defines the settings list and how a selection maps to persisted settings. Each row selects one model and location. The recording settings endpoint loads the list without probing the file engine. A new streaming runtime needs its own adapter for ordered PCM, finish and cancellation. The browser and portable server runtime share a WASM decoder. On Linux, an optional native worker uses the same pinned upstream revision and weights. Run `scripts/build-tiny-native.sh /path/to/plugins/kenzo-voice/tinyasr` with Rust, curl and gzip on the BB server to install it in the model cache. The server picks the runtime before the first frame and keeps it until finish or cancellation. Run `TINYASR_CACHE=/path/to/cache npm run test:server` after building to exercise the packaged worker with verified model assets.


## Extending Model Hub

`src/hub.ts` defines the package schema, source aliases and recognized file layouts. `src/hub-catalog.ts` discovers revisions on BB. `src/benchmarks.ts` maps numeric measurements by exact reference ID. Add a new compatible export through the UI or CLI. For a different architecture, extend the ID schema, file selection, canonical filenames, download query and offline recognizer factory in `python/hub.py`. Add language constraints and fixtures. Only add a benchmark mapping when a matching measurement exists.

`src/hub-runtime.ts` runs on BB and enrolled machines and stages installations outside the active revision. `src/tiny-server.ts` hands the current session its own process. The Python worker accepts the same length-prefixed PCM protocol as the native TinyASR worker. It decodes a bounded rolling phrase for preview and commits segments at low-energy boundaries. The same worker finalizes the text. Model switches invalidate the spare decoder while in-flight recordings retain theirs.
