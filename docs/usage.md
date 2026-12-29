[← Getting Started](getting-started.md) · [Back to README](../README.md) · [Configuration →](configuration.md)

# Dictation and Text Processing

How to start and stop recording, where the text goes, and what happens to it after recognition.

## How to Dictate

**Settings → Kenzo Voice → Interface → Collapse empty composer** starts empty chats with the microphone and editor on one line. BB's automatic focus keeps it compact. Tap the text area or type to open it. An empty field folds when you click away or after a minute of inactivity. Tap the mic directly to dictate. The editor grows when the first words arrive. Kenzo Voice pauses folding during recording and recognition and keeps text drafts open. Leave Composer Auto-collapse disabled when using this mode so only one timer controls the composer.

| Method | What happens |
|--------|--------------|
| Microphone button in the BB composer | tap to record, ↵ to send, ✓ to keep a draft, or × to cancel |
| Holding the hotkey longer than 280 ms | recording runs while the key is held; release it and recording stops |
| Two quick presses (the second within 420 ms) | recording continues hands-free until the next press |
| A single short press with no second one | after 420 ms the recording is cancelled without recognition |

The default hotkey is **right Option** on macOS and other systems and **right Ctrl** on Windows. Windows and the other systems have separate hotkey settings.

Recordings shorter than 500 ms are discarded with a "too short" message. While recording, a bar with the sound waveform is shown in the composer. Recording is not interrupted when you move between threads, files and settings.

> [!NOTE]
> **Live transcript** appears inside the original draft at the captured selection. Cancel restores the selection and text. TinyASR consumes a single stream on the selected device or BB server. The center waveform is an audio meter. Tapping it leaves the recording running.

## Where the Text Goes

The text is inserted into the draft of **the composer where recording started**, at the cursor position. If that composer is already closed, the plugin appends the text to the saved BB draft and takes you back to it.

If the draft or the selection changed during recognition, the plugin does not insert the text into a different composer and shows a warning instead.

## Interrupted dictation

If the stream fails, check the last visible text in the draft. The plugin cancels sending and never uploads the full recording to a second engine.

## Stop on Silence

The `silenceStopSeconds` setting (default `0` — off) stops recording after a pause of the given length. The interface offers 1, 1.5, 2, 2.5, 3 and 5 seconds.

A pause counts only after speech has lasted at least 300 ms. While the hotkey is held, stop on silence does not trigger.

## Auto-send

The `autoSend` setting (off by default) sends the message right after the text is inserted. The plugin **does not send the message** if:

- the draft, route or selection changed after recording started;
- the text had to be appended to the saved draft rather than the open composer;
- attachments are still uploading in the composer;
- AI editing is enabled in `intent` mode or with the `manual` trigger.

Tap **Send** on the recording bar during recording or recognition, on mobile or desktop. `Enter` during recognition or while holding Space also works when the corresponding setting is enabled. Explicit Send works with `intent` mode or the `manual` trigger, but still checks the original draft, route, and selection, including after a retry.

## Keys During Dictation

The `sendOnEnterDuringTranscription` setting (off by default) adds keyboard control while a recording is active. When it is off, `Enter` and `Escape` behave exactly as without the plugin.

| Key | During recording | During recognition |
|-----|------------------|--------------------|
| `Enter` | stops recording and sends once recognition finishes | sends the message as soon as the text is inserted |
| `Escape` | cancels the recording | cancels recognition |

The keys work only in the editor of the composer where the recording started, or when nothing on the page has focus. Buttons, links, the recording bar, other fields and other threads' composers keep their own `Enter` and `Escape`. The send button displays a check when sending is queued.

## Hold Space to Dictate

The `holdSpace` setting (off by default) starts recording when Space is held in the thread composer and stops it when Space is released. A short tap types an ordinary space.

| Setting | Default | Effect |
|---------|---------|--------|
| `spaceHoldDelayMs` | `300` | how long Space must be held before recording starts, 150–1000 ms; the interface offers 200, 250, 300, 400 and 500 ms |
| `holdSpaceAnywhere` | `false` | also start recording when nothing has focus on an open chat screen; a short tap then does nothing, so Space does not scroll the page |
| `spaceEnterSend` | `false` | `Enter` while holding Space stops recording and sends the message; when off, it stops recording into the draft |

`Escape` while holding Space cancels the recording. Stop on silence does not trigger while Space is held.

Space keeps its usual action when focus is on an input field, button, link, `summary`, tab, list option, menu item, media player, terminal or another editor. Editors of queued and sent messages are not intercepted either: recording goes only into the composer of the open thread.

## Text Processing

Under **Settings → Kenzo Voice**, choose a language or let Auto detect it from the first spoken words. English terms standardize common abbreviations such as BB and LLM. Under **Vocabulary and text**, add names separated by commas or newlines. Cleanup options cover fillers, quotation marks, and spacing.

## See Also

- [Configuration](configuration.md) — all dictation, vocabulary and AI pass settings
- [Troubleshooting](troubleshooting.md) — timeouts and missing auto-send
- [Architecture](architecture.md) — the recording path from the browser to the recognition machine
