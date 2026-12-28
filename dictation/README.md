# Dictation

Say it instead of typing it. A mic beside Send records you, and your own machine turns it into text. No audio goes to a
speech service.

## What it needs

- **A speech model on the machine Pi runs on.** Press the mic: without a model it offers two to download, 740 and
  886 MB. **Your settings → Preferences → Dictation → Get a speech model** has them too. The download goes on with the
  sheet closed, and after a break in the connection where it stopped.
  - They go into Hugging Face's cache, `~/.cache/huggingface/hub`. Any whisper or parakeet model of
    [Handy](https://handy.computer) already there works as well, whether Handy or the `hf` tool brought it.
- **A page at an https address or on localhost**, or the browser gives no microphone.
- **You are the Pi's owner.** Nobody else sees the mic.

After a first install of this repository run `npm install` in it and restart Pi.

## Use

- Press the mic to record (a rising tone), again to stop (a falling tone). It turns yellow while it transcribes, then
  the words stand at your cursor, for you to send.
- Rather not press Send? Turn on **Send by itself** in the settings below, and stopping the mic also sends the message,
  with whatever else stands in the field. If it heard no words, or you opened another chat meanwhile, nothing is sent.
- If something fails, the reason shows above the mic for a few seconds.
- **Your settings → Preferences → Dictation** has the language you speak (Ukrainian, English or Detect), the model and
  **Send by itself** (off by default). The language starts as Ukrainian: change it if you speak something else.
- A task on the [kanban](../kanban/) board has the same mic. There it only writes.

## Limits

- The model takes about 900 MB of memory while it is loaded. It goes ten minutes after your last dictation, so the first
  one after a pause waits for it to load.
