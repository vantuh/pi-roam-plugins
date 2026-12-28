# Dictation

Say it instead of typing it. A mic beside Send records you, and your own machine turns it into text. No audio goes to a
speech service.

## What it needs

- **A speech model on the machine Pi runs on.** The plugin doesn't download one. It looks for a whisper or parakeet
  model of [Handy](https://handy.computer) in Hugging Face's cache, `~/.cache/huggingface/hub`. Hugging Face's own
  `hf` tool puts one there:

  ```sh
  hf download handy-computer/whisper-large-v3-turbo-gguf whisper-large-v3-turbo-Q8_0.gguf
  ```

  Without one the mic is there, but a dictation ends in an error.
- **A page at an https address or on localhost**, or the browser gives no microphone.
- **You are the Pi's owner.** Nobody else sees the mic.

After a first install of this repository run `npm install` in it and restart Pi.

## Use

- Press the mic to record (a rising tone), again to stop (a falling tone). It turns yellow while it transcribes, then
  the words stand at your cursor. It never sends for you.
- If something fails, the reason shows above the mic for a few seconds.
- **Your settings → Preferences → Dictation** has the language you speak (Ukrainian, English or Detect) and the model.
  Ukrainian is the default: change it if you speak something else.
- A task on the [kanban](../kanban/) board has the same mic.

## Limits

- The model takes about 900 MB of memory while it is loaded. It goes ten minutes after your last dictation, so the first
  one after a pause waits for it to load.
