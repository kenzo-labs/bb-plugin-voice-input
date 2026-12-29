[Back to README](../README.md) · [Dictation and Text Processing →](usage.md)

# Getting Started

## Installation

Use BB 0.48.1 or later and Plugin SDK 0.6.104 or later. Disable any other plugin that handles the BB microphone. From the project folder run the following commands.

```sh
npm ci
npm run build
bb plugin install .
```

Open **Settings → Kenzo Voice** and choose the speech language and a TinyASR location. **On device** processes speech in the browser. **BB server** streams audio to your BB instance. A connected machine receives audio through BB. The first use downloads about 37–47 MB to the chosen location.

## Verify

1. Tap the BB microphone and grant microphone access.
2. Dictate a sentence. With live text enabled, words appear directly in the editor.
3. Tap ✓ to edit the draft. During dictation, ↵ finishes and sends in one tap, and × cancels.

The separate BB voice service and its [CLI](cli.md) handle audio files. Microphone dictation needs no file engine, API key or voice service change.

## Rollback

1. Disable Kenzo Voice with `bb plugin disable kenzo-voice`, enable your previous plugin and, if you changed it, restore the previous voice service with `bb settings ai-services set voice <previous-service-id>`.
2. Install the previous plugin version with the usual `bb plugin install <path>`. The repository has no separate uninstall or version-pinning script.
3. Do not delete the plugin data folder on the recognition machine until you have moved the recordings, history and keys: it is not part of the built package.

## See Also

- [Configuration](configuration.md) — engines, keys, vocabulary and data locations
- [CLI Commands](cli.md) — all `bb kenzo-voice` commands
- [Troubleshooting](troubleshooting.md) — what to do when recognition does not work
