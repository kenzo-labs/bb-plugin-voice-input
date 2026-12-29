[← Dictation and Text Processing](usage.md) · [Back to README](../README.md) · [CLI Commands →](cli.md)

# Configuration

Open **Settings → Kenzo Voice**. Choose **Speech language** and **Run on**. The language determines the package. Install it at the selected location or let it download on first use. The status distinguishes an installed package from an unused decoder already loaded into memory.

On device keeps audio in the current browser. BB server processes audio directly. Selecting an enrolled machine forwards audio from BB to that host. A machine that goes offline interrupts the recording. The target stays fixed throughout the recording. Settings are shared across clients of the same BB instance, while each browser has its own device cache.

## Model Hub

For Parakeet or Whisper, select **BB server** or a connected machine in **Run on**, then open **Model Hub**. Changing the target selects TinyASR there. **Install** downloads the files to the chosen machine. Wait for verification and press **Use**. **My models** shows that machine's imported packages and the built-in TinyASR option. The selected model can stay warm. Parakeet uses its automatic multilingual decoder. Multilingual Whisper also offers explicit language selection. Settings apply to everyone sharing the instance.

- **Catalog** requests public package metadata from Hugging Face and [benchmark numbers](https://dkaraush.github.io/tinyasr/benchmark.html) when opened, at most daily unless you press ↻. Cached results last until the BB plugin restarts. A new revision needs a separate update click. Previous files may remain on disk.
- **Add** accepts a public Hugging Face repository URL or ID. Official NVIDIA Parakeet TDT 0.6B v2/v3 and OpenAI Whisper links resolve to corresponding sherpa-onnx exports. Inspect the resolved repository link, model license and size before installing. Other repositories must identify Whisper or Parakeet in their name and have a matching file layout.
- For local files, choose the whole set together. Whisper requires `<prefix>-encoder.int8.onnx`, `<prefix>-decoder.int8.onnx` and `<prefix>-tokens.txt` (an empty prefix without a hyphen also works). Parakeet TDT uses `encoder.int8.onnx`, `decoder.int8.onnx`, `joiner.int8.onnx`, `tokens.txt` and `encoder.int8.weights` if present. Keep the panel open during upload. A maximum of 4 GB applies per package. Use only trusted weights. The browser sends the files through BB to the chosen destination.
- The first installation needs a supported Python 3.11–3.14 CPU platform, internet access to PyPI and free space for the private runtime and weights. Python is invoked as `python3` on macOS/Linux or `python` on Windows. The installer uses pinned pip, NumPy and sherpa-onnx wheels. It loads the recognizer before activating the revision. No audio goes to the catalog or benchmark sites.
- The comparison language changes only the ranking. Lower FLEURS WER (word errors) or CER (character errors) is better. A missing number means no matching measurement. Speed is the reference model's audio duration divided by processing time on M5 Pro, with different runtimes from this plugin. The last finish time is the selected machine's decoder latency after the final frame, excluding transport. It resets on restart. Only timings are retained in memory.

## File Recognition Engines

These engines serve separate file requests through the BB voice service and [CLI](cli.md). Switching TinyASR locations leaves the file engine unchanged.

| Engine | Where it runs | Requirements |
|--------|---------------|--------------|
| `whisper` (default) | locally, `mlx-whisper` | macOS on Apple Silicon, Python 3, `ffmpeg` |
| `gigaam` | locally, GigaAM v3 (PyTorch) | Python 3, `ffmpeg`; the model is built for Russian speech |
| `groq` | cloud, OpenAI-compatible API | Groq key |
| `openai` | cloud | OpenAI key |
| `google` | cloud, Gemini API | Google key |

Local engines do not send audio outside the machine.

Whisper models to choose from: `large-v3 4-bit` (default, faster), `large-v3` (full accuracy), `turbo`.

## Recognition Machine

The `machine` setting defines where recognition runs. An empty value (the default) means automatic selection among the connected machines:

1. the machine with the same host name as the BB server;
2. otherwise the first macOS machine;
3. otherwise the first connected machine.

CLI commands accept `--machine <name>`; otherwise they use the saved `machine` value.

## Interface Language

Settings, recording controls, notifications and plugin error messages are translated into English, Russian, Portuguese, Spanish, German, French, Chinese and Japanese.

- New installations follow the BB interface language (`uiLanguage: auto`, **Same as BB** on the page). You can choose a language explicitly; an existing choice is preserved.
- Regional codes such as `pt-BR` and `ru-RU` use the translation of the base language; unsupported languages use English.
- The interface language travels with the recognition request and does not change the saved config.
- The speech language (`tinyLanguage` for dictation, `language` for files) is a separate setting.
- Technical messages from third-party services may stay in their original language.

## Cloud Provider Keys

| Key source | Where it is stored | Where cloud recognition runs |
|------------|--------------------|------------------------------|
| Env Catalog | on the BB server in Env Catalog; a copy is delivered to the machine | **on the BB server** — no machine needed |
| Previously stored key | `secrets.json` on the machine, mode `0600` | on the recognition machine |
| Machine environment variable (`*KeyEnv`) | the process environment on the machine | on the recognition machine |

Key selection rules:

- If an environment variable is set for the engine (`openaiKeyEnv`, `groqKeyEnv`, `googleKeyEnv`, `aiPassKeyEnv`), the machine takes the key **only from it**.
- One key serves both the engine and the AI pass when their API address is the same. There is no need to enter it twice.
- Key values are never returned to the page: it sees only a "key is set" flag.

## All Settings

### Recognition and Vocabulary

| Key | Default | Description |
|-----|---------|-------------|
| `engine` | `whisper` | recognition engine |
| `machine` | `""` | recognition machine; empty means automatic selection |
| `whisperModel` | `large-v3 4-bit` | Whisper model |
| `language` | `auto` | speech language: `auto`, `ru`, `en`, `de`, `fr`, `es`, `pt`, `it` |
| `uiLanguage` | `auto` | interface language: `auto` (same as BB) or `en`, `ru`, `pt`, `es`, `de`, `fr`, `zh`, `ja` |
| `vocabulary` | `""` | term vocabulary |
| `vocabularyPrompt` | `true` | pass the vocabulary to the engine as a hint |
| `vocabularyRepair` | `true` | repair garbled terms using the vocabulary |
| `cleanupFillers` | `true` | remove filler words |
| `cleanupQuotes` | `true` | fix quotes and spacing |

### Cloud Providers

| Key | Default |
|-----|---------|
| `openaiBaseUrl` / `openaiModel` | `https://api.openai.com/v1` / `gpt-4o-transcribe` |
| `groqBaseUrl` / `groqModel` | `https://api.groq.com/openai/v1` / `whisper-large-v3-turbo` |
| `googleBaseUrl` / `googleModel` | `https://generativelanguage.googleapis.com` / `gemini-3.5-transcribe` |
| `openaiKeyEnv`, `groqKeyEnv`, `googleKeyEnv` | `""` — name of the machine environment variable holding the key |
| `openaiKeyCatalog`, `groqKeyCatalog`, `googleKeyCatalog` | `""` — name of the Env Catalog entry |

### AI Pass

| Key | Default | Description |
|-----|---------|-------------|
| `aiPassEnabled` | `false` | enable the AI pass |
| `aiPassTrigger` | `automatic` | `automatic` or `manual` (Improve button) |
| `aiPassMode` | `terms` | `terms` or `intent` |
| `aiPassPrompt` | `""` | custom instruction for `intent`, up to 8000 characters |
| `aiPassThreadContext` | `false` | send thread context to the model; `intent` mode only |
| `aiPassContextMessages` | `6` | how many recent thread messages to include, 0–20 |
| `aiPassContextDraft` | `true` | include the draft before the cursor |
| `aiPassBaseUrl` | `https://api.openai.com/v1` | OpenAI-compatible API address |
| `aiPassModel` | `""` | model; while it is empty, the AI pass does not run |
| `aiPassKeyEnv`, `aiPassKeyCatalog` | `""` | key source, same as for providers |

### Dictation and Recordings

| Key | Default | Description |
|-----|---------|-------------|
| `hotkeyEnabled`, `hotkeyCode` | `true`, `AltRight` | hotkey on macOS and other systems |
| `hotkeyAlt`, `hotkeyCtrl`, `hotkeyShift`, `hotkeyMeta` | `false` | required modifiers |
| `hotkeyWinEnabled`, `hotkeyWinCode` | `true`, `ControlRight` | hotkey on Windows |
| `hotkeyWinAlt`, `hotkeyWinCtrl`, `hotkeyWinShift`, `hotkeyWinMeta` | `false` | modifiers on Windows |
| `silenceStopSeconds` | `0` | stop on silence, 0–10 s; `0` means off |
| `autoSend` | `false` | auto-send after insertion |
| `streamModel` | `tinyasr` | The single streaming engine for chat dictation. |
| `tinyLanguage` | `auto` | Auto chooses English, Russian or Ukrainian. Other options use the explicit recognition tag in `src/speech-packs.ts`. |
| `tinyPlace` | `device` | Run on this device or set `server` to stream PCM to BB. |
| `tinyHost` | `""` | With server processing, an empty value runs on BB itself. A machine ID routes sessions to that host. |
| `tinyWarm` | `true` | Keep one unused decoder loaded on the selected server or machine. Device mode does not reserve memory. |
| `tinyTerms` | `true` | Normalize spoken BB and LLM in the draft and final result. |
| `livePreview` | `true` | Display live text inside the composer. Hiding it keeps TinyASR streaming. |
| `sendOnEnterDuringTranscription` | `false` | `Enter` and `Escape` control an active recording, see [Keys During Dictation](usage.md#keys-during-dictation) |
| `holdSpace` | `false` | hold Space in the composer to dictate, see [Hold Space to Dictate](usage.md#hold-space-to-dictate) |
| `holdSpaceAnywhere` | `false` | hold Space to dictate also when nothing has focus |
| `spaceHoldDelayMs` | `300` | how long Space must be held before recording starts, 150–1000 ms |
| `spaceEnterSend` | `false` | `Enter` while holding Space sends the message |
| `saveRecordings` | `true` | keep file service recordings on the machine |
| `keepDays` | `14` | how many days to keep recordings, 0–3650; `0` means never delete |

A settings change is validated as a whole: if even one field in the change is invalid, none of them is saved. Changes limited to the streaming settings above skip delivery to recognition machines.

## Where Data Is Stored

| Data | Location |
|------|----------|
| Settings | the plugin KV store on the BB server |
| Last applied config | `config.json` in the plugin data folder on the machine |
| Keys | `secrets.json` in the same folder, mode `0600` |
| Recordings | `recordings/` in the same folder; deleted according to `keepDays` after a successful recognition |
| Transcript history | `history.jsonl` in the same folder; not cleared together with recordings |
| Engine environments and daemons | `venv-<engine>/`, `voiced-<engine>.sock`, `voiced-<engine>.log` in the same folder |
| Whisper models | `~/.cache/huggingface/hub/` of the machine user |
| GigaAM models | `~/.cache/gigaam/` of the machine user |

Cloud recognitions on the BB server (with a key from Env Catalog) keep no history and save no recordings.

## See Also

- [Dictation and Text Processing](usage.md) — how the settings affect dictation
- [CLI Commands](cli.md) — `bb kenzo-voice config` and other commands
- [Architecture](architecture.md) — why settings and keys are stored in different places
