[← Configuration](configuration.md) · [Back to README](../README.md) · [Troubleshooting →](troubleshooting.md)

# CLI Commands

The plugin registers the `bb kenzo-voice` command group. Without a subcommand, `status` runs.

## Dictation models

```sh
bb kenzo-voice hub list
bb kenzo-voice hub refresh
bb kenzo-voice hub inspect nvidia/parakeet-tdt-0.6b-v3
bb kenzo-voice hub install nvidia/parakeet-tdt-0.6b-v3 --machine server
bb kenzo-voice hub installed --machine server
bb kenzo-voice hub use nvidia/parakeet-tdt-0.6b-v3 --machine server
bb kenzo-voice hub use tinyasr --machine server
```

Replace `server` with an enrolled machine name or ID. Omitting the flag targets the selected remote machine or the BB server. Installation runs asynchronously. Check `installed` for progress, errors and installed revision IDs before switching. Use accepts a repository ID, a supported link or the full ID returned by `installed`.

## Command List

| Command | What it does |
|---------|--------------|
| `bb kenzo-voice status [--machine <name>]` | shows the data folder, the Python and `ffmpeg` paths, the number of recordings and the engine status |
| `bb kenzo-voice setup [whisper\|gigaam] [--reinstall] [--machine <name>]` | installs an engine on the machine (by default the one selected in the settings) and pushes the config |
| `bb kenzo-voice download [whisper\|gigaam] [--machine <name>]` | downloads the engine model in advance; at the end it shows the downloaded size, if known |
| `bb kenzo-voice transcribe <path> [--machine <name>]` | transcribes a file that **is already on the recognition machine** |
| `bb kenzo-voice history [N] [--machine <name>]` | prints the last N transcripts (1–200) |
| `bb kenzo-voice config [key value]` | without arguments shows the settings; with arguments changes one setting |
| `bb kenzo-voice apply-settings` | pushes the current settings to all connected machines |

## Examples

```sh
# Status of the selected machine
bb kenzo-voice status

# Install GigaAM on a specific machine, recreating the environment
bb kenzo-voice setup gigaam --reinstall --machine studio-mac

# Switch the engine to Groq
bb kenzo-voice config engine groq

# The last five transcripts
bb kenzo-voice history 5
```

## Behavior

- `config` works **without a connected machine**: settings are stored on the BB server. An unknown key or a value of the wrong type ends the command with exit code 1.
- All other commands except `apply-settings` first pick a machine: `--machine`, then the saved `machine` setting, then automatic selection (see [Configuration](configuration.md#recognition-machine)).
- `setup` and `download` return exit code 0 only if the engine is ready.
- Any command error is printed to stderr with exit code 1; an unknown subcommand also exits with 1.

## Timeouts

| Operation | Timeout |
|-----------|---------|
| `setup` | 30 minutes |
| `download` | 60 minutes |
| `transcribe` | 10 minutes |

## See Also

- [Getting Started](getting-started.md) — the order of the first setup
- [Configuration](configuration.md) — keys for `bb kenzo-voice config`
- [API Reference](api.md) — the RPC methods behind these commands
