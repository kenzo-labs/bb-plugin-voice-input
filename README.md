# Kenzo Voice

Kenzo Labs fork of [BB Voice Input by Kirill Vechkasov](https://github.com/VKirill/bb-plugin-voice-input) with a compact recorder and live text inspired by Parakeet Live.

Dictation updates the BB editor directly at the captured selection. The editor locks while provisional words are visible. Tap ↑ while speaking to send the final transcript, or tap the waveform to keep it as a draft. Cancel leaves the draft unchanged.

**General → Dictation model** lists TinyASR, Whisper, GigaAM, Groq, OpenAI and Google. Select TinyASR for streaming. Choose **On device** to keep speech in the browser or **BB server** to send mono PCM to your BB instance. Both use a single session for live text and final words. The file transcription service keeps its separate engine. Incomplete streams never trigger a second engine or automatic submission.

On first use the selected location downloads about 40 MB from a [pinned TinyASR revision](https://github.com/dkaraush/tinyasr/tree/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0), including TinyASR (GPL-3.0-or-later), TinyLID and [Silero VAD](https://github.com/snakers4/silero-vad) (MIT). Only static files are requested from GitHub. Downloads are verified and cached. Auto selects Russian, English or Ukrainian once from the opening speech. Optional term corrections normalize BB and LLM and respect the vocabulary. TinyASR skips audio history and automatic AI editing.

Requires **BB 0.48.1+ / Plugin SDK 0.6.104+**.

## Quick Start

Disable any other microphone interceptor first. The original Voice Input keeps its own settings and history.

```sh
npm ci
npm run build
bb plugin install .
bb settings ai-services set voice kenzo-voice
bb kenzo-voice setup
bb kenzo-voice status
```

Local engines need Python 3 and `ffmpeg` on the recognition machine. Cloud engines need a provider key. See [Getting started](docs/getting-started.md) for details.

## Key Features

- **Five engines** — Whisper (MLX) and GigaAM v3 locally, on the selected BB machine; Groq, OpenAI and Google in the cloud.
- **Pick the machine** — recognition runs on any connected BB machine. With a key from Env Catalog, cloud dictation runs on the BB server even when that machine is offline.
- **Term vocabulary** — garbled names are repaired by matching consonant skeletons, so "Mail X" becomes MLX.
- **Optional AI pass** — strict term repair or contextual editing, automatic or on demand with **Improve / Undo** (`Mod+Shift+U`).
- **Safe dictation** — text goes to the composer where recording started. Tap Send on the recording bar to queue an unchanged draft, or enable automatic sending.
- **Failed recording recovery** — retry or download a failed recording from its original composer without recording it again.
- **Eight interface languages** — English, Russian, Portuguese, Spanish, German, French, Chinese and Japanese.

## Example

Hold the hotkey (right Option on macOS, right Ctrl on Windows), speak, release. Or work from the terminal:

```sh
bb kenzo-voice config engine groq      # switch to a cloud engine
bb kenzo-voice download whisper        # fetch a local model in advance
bb kenzo-voice history 5               # last five transcripts
```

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
