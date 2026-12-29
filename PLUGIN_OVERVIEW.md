## Kenzo Voice

Tap the BB microphone and speak. TinyASR writes directly into your draft as you talk. The waveform in the middle of the composer follows your voice.

- **↵ Send** finishes dictation and sends the message.
- **✓ Keep draft** lets you edit the result first.
- **× Cancel** restores the original text.

## Setup

In **Settings → Kenzo Voice**, choose **On device** for browser recognition or **BB server** to process speech on your BB instance. The first use downloads about 40 MB. Both locations use one recognition session for live and final text.

Auto detects Russian, English or Ukrainian from the start of your speech. You can also choose a language, adjust shortcuts and add terms to your vocabulary.

Requires BB 0.48.1+ and Plugin SDK 0.6.104+.

## Credits

Kenzo Labs fork of [BB Voice Input by Kirill Vechkasov](https://github.com/VKirill/bb-plugin-voice-input).


This plugin is an adaptation of [Voica](https://voica.ru/), a macOS dictation app by Ivan Ushakov, for BB. The vocabulary repair, the AI correction prompt and the cleanup approach come from Voica (MIT). Source: [github.com/Inhum/voica](https://github.com/Inhum/voica).
