## Dictate into the chat

Tap the microphone and watch your words appear at the cursor. The waveform follows your voice. Tap ↵ to send, ✓ to review the draft, or × to restore the original text.

## Choose a language and a machine

Open **Settings → Kenzo Voice**. Choose a speech language to select its TinyASR package. Auto detects English, Russian or Ukrainian. For other languages, choose the language or writing system directly. The interface is available in eight languages.

- **On device** processes audio in the browser.
- **BB server** sends audio to your BB instance.
- **Connected machine** routes audio through your BB server to the selected host. The host must stay online during dictation.

Install in advance or let the first recording download the verified model files from GitHub. Allow about 37–47 MB for the first language pack at each location. Keep a server or machine model in memory for faster starts, or turn this off to release memory between recordings.

Dictation requires microphone access and BB 0.48.1+ with Plugin SDK 0.6.104+. No paid service or API key is required.

## Model Hub

Choose a server or connected machine, open Model Hub and compare speech models across languages. Install a compatible [Parakeet or Whisper package](https://huggingface.co/csukuangfj) or import your own sherpa-onnx INT8 files. The machine needs Python 3.11–3.14 and access to PyPI on first installation. Review the license of each model before use.

[Reference measurements](https://dkaraush.github.io/tinyasr/benchmark.html) show FLEURS error rates and M5 Pro throughput. Actual speed and accuracy depend on your hardware, model export and speech.

## Credits

Kenzo Labs fork of [BB Voice Input by Kirill Vechkasov](https://github.com/VKirill/bb-plugin-voice-input). Speech recognition uses [TinyASR](https://github.com/dkaraush/tinyasr) with [Silero VAD](https://github.com/snakers4/silero-vad). The vocabulary repair, AI correction prompt and cleanup approach come from [Voica by Ivan Ushakov](https://github.com/Inhum/voica) (MIT).
