# Dictation

Ported from pi-durable-agent's `dictation` extension. A mic beside Send in every composer: the browser records, and
this machine transcribes with [transcribe-cpp](https://www.npmjs.com/package/transcribe-cpp) (a Handy whisper or
parakeet GGUF on Metal). No audio goes to a speech service. Owners only.

- **Use.** Press the mic to record (a rising tone), again to stop (a falling tone). The words go in at the caret; it
  never sends. The model loads while you speak (the mic turns yellow while it loads or transcribes). A failure says why
  above the mic for a few seconds.
- **Your settings → Preferences → Dictation:** the language you speak (Ukrainian by default, English, or Detect; a
  parakeet model always detects) and the model (the first found by default: the `large-v3-turbo` `Q8_0` first, then the
  other turbos, then the rest, under `~/.cache/huggingface/hub`).
- **In other plugins' fields.** `DictationMic` (`contract.web.ts`) is the same mic as a component token: a plugin here
  imports it by relative path and puts it beside a field with `insert` (the words, at its caret) and `focus`. It draws
  nothing where this plugin is off or the person is no owner, so nobody needs to require it. The kanban board uses it.
- Microphone access needs a secure page (HTTPS or localhost).

## How it runs

The page resamples a take to 16 kHz mono 16-bit PCM and sends it in parts of 150 kB (`Dictation.audio`), then asks for
the text (`Dictation.transcribe`); the server joins the parts (32 MiB at most) and hands them to the transcriber.

The transcriber (`transcriber.mjs`) is a process under the machine's own Node, found through the login shell: Pi's own
Node refuses native modules signed by others, and transcribe-cpp is one. It keeps the model loaded (about 900 MB with
Metal) until ten minutes pass without a dictation, then ends; the next dictation starts it again.

`transcribe-cpp` is a dependency of this repository: run `npm install` here, then restart Pi.
