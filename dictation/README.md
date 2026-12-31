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

## Which model

| | Parakeet Ultra | Whisper large-v3-turbo |
| --- | --- | --- |
| Plain Ukrainian, words wrong | **5.9%** | 7.1% |
| A short phrase, once loaded | **0.04 s** | 0.65 s |
| English terms inside Ukrainian | as they sound: "реект", "пол реквіст" | **mostly as they are written: "React", "pull request"** |
| The language you pick | ignored, it tells by itself | taken as a hint |

Take Parakeet, or Whisper if you mix in a lot of English terms. Neither gets every one: "git rebase" came out wrong with
both. With both here Whisper is used until you pick another under **Model**.

<sub>Measured on an Apple M4 Pro: the words on 249 recordings of
[FLEURS](https://huggingface.co/datasets/google/fleurs) in Ukrainian, read aloud by people; the terms on only ten phrases
said by macOS's own voice, so take that row as a hint.</sub>

## Use

- Press the mic to record (a rising tone), again to stop (a falling tone). It turns yellow while it transcribes, then
  the words stand at your cursor, for you to send.
- It is yellow too while the browser hasn't given it the microphone yet. A press then calls it off.
- Leaving the chat ends the recording as a press does, and its words come when you are back there. On a phone another
  tab over the chat ends it too, and the words wait in the field.
- One recording lasts 15 minutes at most. Then it stops by itself, says so, and what you said goes on to its words.
- The screen stays on while it records, so a phone doesn't lock in the middle of a long take.
- Rather not press Send? Turn on **Send by itself** in the settings below, and stopping the mic also sends the message,
  with whatever else stands in the field. Nothing is sent if it heard no words, if the recording stopped without your
  press, if you opened another chat or a phone's tab meanwhile, or if the words came late.
- If the microphone fails, the reason shows above the mic for a few seconds.
- **Your settings → Preferences → Dictation** has the language you speak (Ukrainian, English or Detect), the model and
  **Send by itself** (off by default). The language starts as Ukrainian: change it if you speak something else.
- A task on the [kanban](../kanban/) board has the same mic. There it only writes.

## When the connection breaks

What you said stays in this browser until its words stand in the field, also over a reload.

- **You can go on recording,** and even start, while you are offline.
- **It goes out by itself** once Pi is connected again. Until then the mic is a crossed-out cloud, and beside it stands
  "Saved. Goes out when you are online." What had arrived isn't sent again.
- **If it can't be transcribed,** or no words were heard, the reason stands there instead, and it waits for you.
- **Two small buttons** try it again now, or throw it away. Nothing is thrown away without that press, but a tap of
  under half a second.
- It belongs to the chat or the task you said it for, and waits for you there. It never goes to another. What you said
  for a new chat or a new task goes along when you send or add that; Cancel in a new task throws it away too.

## Limits

- While a recording waits, that mic can't record another one.
- If the phone or the browser ends the whole page in the middle of a recording, that recording is lost. What you had
  stopped is safe.
- A browser that refuses to store anything, such as some private windows, keeps it only while the chat is open. The mic
  says so.
- A recording that still waits for a chat you delete stays in the browser until you clear Pi's data there.
- Under a dialog, a phone's sidebar or another tab of the browser it goes on recording until you come back and press.
- The model takes about 900 MB of memory while it is loaded. It goes ten minutes after your last dictation, so the first
  one after a pause waits for it to load.
- A new chat's screen, and a board's new task, is one place for all windows of a browser. With it open in two windows at
  once, or if you open an older chat in the moment after Send, what still waits may end up in the next new one.
