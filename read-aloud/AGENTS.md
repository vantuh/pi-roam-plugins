# Building read-aloud

What it does for people is in `README.md`.

- **The path of a reading.** `pieces.ts` turns the answer's Markdown into pieces of whole sentences, one language each;
  `player.ts` asks `Voice.say` for them two ahead and plays the WAVs one after the other; `speech.ts` has `pi-speech` say
  them (`POST /speak`). One reading on a page at a time.
- **The speed is the browser's.** `pi-speech` always speaks at 1 and the page's audio element plays that faster or
  slower, keeping the pitch. Never pass the speed to `pi-speech`: Supertonic leaves words out at 1.3 and more, short
  sentences first. The element plays blob URLs, which `server.ts` adds to the page's CSP: a page opened before that needs
  a reload.
- **The pauses are in the voices' sound,** not a wait for it: Supertonic leaves 1 to 1.5 seconds of silence between two
  sentences, while a piece is made in a tenth of a second and two pieces ahead. `pauses.ts` cuts every silence to 0.35 s
  before the page plays it, and the speed shortens that further. Streaming would change nothing.
- **The files** (`files.ts`) are pinned by commit, length and sha256: pi-roam-voice's `pi-speech` for the system and
  Supertonic's voices. For a newer pi-speech take both from the same release (`executables.ts`,
  `speech/crates/engine/src/models.rs`), then listen to it.
- **The recognizer isn't downloaded.** `pi-speech` refuses to speak until its 740 MB recognizer is there, but checks only
  that file's length and never reads it to speak, so a sparse file stands in for it (`UNUSED_RECOGNIZER`). Check that
  this still holds before you pin a newer one.
- **The licence** is accepted by a person, in the sheet of the first press (`set-up.tsx`). Nothing is downloaded before
  that, and nothing but the files being there records it: delete them and the sheet asks again.
- **`pi-speech` runs** from the first piece until ten minutes without one, on 127.0.0.1 with a token made at each start,
  and ends with its input, so with the Pi. It never gets the Pi's environment.
- **The speaker's place.** Pi Roam has no slot in the row under an answer, so this draws around `AnswerFoot`
  (`../projects/wrap.tsx`): the built-in row with the speaker beside Quote. A plugin of others that replaces `AnswerFoot`
  hides one of the two.
- `test/page.test.ts` opens a browser and runs only when asked (its head says how). No test downloads the voices.
