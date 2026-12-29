# Kenzo Voice

Kenzo Labs fork of [BB Voice Input by Kirill Vechkasov](https://github.com/VKirill/bb-plugin-voice-input) with a compact recorder and live text inspired by Parakeet Live.

Dictation updates the BB editor directly at the captured selection. The editor locks while provisional words are visible. Tap ↵ while speaking to send the final transcript, or ✓ to keep it as a draft. The centered waveform responds to your voice. Cancel leaves the draft unchanged.

In **Settings → Kenzo Voice**, choose a language and where to run recognition. The plugin maps 94 language, dialect and script options to 37 verified TinyASR packages. The browser can process speech on device, or stream audio to your BB server. Selecting a connected machine routes audio through BB to that machine. Keep the active server or machine model in memory for faster starts. Turning this off releases the idle model. The file transcription service keeps its separate engine. Incomplete streams never trigger a second engine or automatic submission.

On first use the selected location downloads about 37–47 MB from a [pinned TinyASR revision](https://github.com/dkaraush/tinyasr/tree/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0), including TinyASR (GPL-3.0-or-later), TinyLID and [Silero VAD](https://github.com/snakers4/silero-vad) (MIT). Only static files are requested from GitHub. Downloads are verified and cached. In Speech language, check one or more of Russian, English and Ukrainian. TinyASR detects the language once per recording from the checked languages only. Selecting one skips detection. Other language packs use a single fixed language. Optional term corrections normalize BB and LLM and respect the vocabulary. TinyASR skips audio history and automatic AI editing.

Requires **BB 0.48.1+ / Plugin SDK 0.6.104+**.

## Model Hub

Open **Settings → Kenzo Voice → Model Hub**. TinyASR runs in the browser, on BB or on an enrolled machine. Choose the BB server or a connected machine first to install Parakeet TDT or Whisper. Each target has its own library. Installation and selection are separate so a download cannot replace your working decoder mid-recording.

The [Hugging Face catalog](https://huggingface.co/csukuangfj) refreshes when opened after 24 hours or when you click ↻. **Add** accepts a public repository link or a set of compatible sherpa-onnx INT8 files. The [comparison](https://dkaraush.github.io/tinyasr/benchmark.html) ranks measured models by error rate for a language. See [configuration](docs/configuration.md) for speed units, model requirements and privacy.

## Quick Start

Disable any other microphone interceptor first. The original Voice Input keeps its own settings and history.

```sh
npm ci
npm run build
bb plugin install .
```

Open **Settings → Kenzo Voice**. Select a language and location and tap the microphone in the composer. The model downloads on first use. A long press of right Option on macOS or right Ctrl on Windows also starts dictation.

**Shortcuts and sending**, **Vocabulary and text** and **Interface** contain optional preferences. File transcription and its CLI are separate from these microphone controls.

## Documentation

| Guide | Description |
|-------|-------------|
| [Getting started](docs/getting-started.md) | Requirements, installation, first check, rollback |
| [Dictation and text processing](docs/usage.md) | Hotkeys, delivery, auto-send, vocabulary, AI pass |
| [Configuration](docs/configuration.md) | Engines, machine, keys, all settings, data locations |
| [CLI commands](docs/cli.md) | `bb kenzo-voice` reference |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and sharp edges |
| [Architecture](docs/architecture.md) | Runtimes, recording path, local daemon |
| [API reference](docs/api.md) | Plugin RPC, host RPC, AI service |
| [Development](docs/development.md) | Build, tests, change rules |

## Contributors

Thanks to [@masalles](https://github.com/masalles) for the missing-key and recording-interface translations in [PR #1](https://github.com/VKirill/bb-plugin-voice-input/pull/1) and [PR #2](https://github.com/VKirill/bb-plugin-voice-input/pull/2).

Thanks to [@aryadovoy](https://github.com/aryadovoy) for recording-session isolation in [#4](https://github.com/VKirill/bb-plugin-voice-input/pull/4) and contextual/manual editing in [#5](https://github.com/VKirill/bb-plugin-voice-input/pull/5), and to [@pierosavi](https://github.com/pierosavi) for the dictation, touch/hotkey and daemon improvements in [#3](https://github.com/VKirill/bb-plugin-voice-input/pull/3). The latter two proposals were integrated selectively with additional safety checks.

Thanks to [@architawr](https://github.com/architawr) for failed recording recovery and the mobile Send control in [PR #18](https://github.com/VKirill/bb-plugin-voice-input/pull/18).

## Credits and License

Adapted from [Voica](https://voica.ru/), created by Ivan Ushakov. The vocabulary repair algorithm, AI correction prompts, and text cleanup heuristics originate from Voica ([source](https://github.com/Inhum/voica)).

MIT — see [LICENSE](LICENSE).
