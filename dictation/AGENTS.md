# Building dictation

What it does for people is in `README.md`.

| On the page | |
| --- | --- |
| `web.tsx` | what Pi gets of it; the composer's mic, which also sends |
| `mic.tsx` | the mic beside any field: what it shows and what a press does |
| `use-microphone.ts` | from the press until what was said is saved |
| `use-takes.ts` | from there until its words stand in the field |
| `takes.ts` | what was said and waits, in the browser's IndexedDB |
| `record.ts` | the browser's sound: microphone, PCM, tones |
| `settings.tsx`, `models-sheet.tsx` | the rows in "Your settings", and the models to download |

| On the server | |
| --- | --- |
| `server.ts` | what the page can ask for (`contract.ts`) |
| `recordings.ts` | the recordings that came, heard once |
| `transcriber.ts`, `transcriber.mjs` | the process that hears them: how it is run, and the process itself |
| `models.ts` | the models here, and their download |

- **The path of a take.** As it ends, the sound goes into IndexedDB as the browser made it (`takes.ts`), and is gone from
  there when its words are in the field. The page resamples it to 16 kHz mono 16-bit PCM, asks which parts of 150 kB the
  server lacks (`Dictation.missing`), sends those (`audio`), then asks for the text (`transcribe`). The model starts
  loading as the recording starts.
- **A break in the connection** fails the calls that are out, so `useTakes` only follows `PageConnection`: each time the
  page is connected, one effect takes the first of `takes` to its words from the start, and `missing` makes that cheap. A
  failure with the connection up waits for a press.
- **On the server** the recordings and the transcriber belong to the plugin, not to `Dictation`: that object ends with the
  page's connection. `Recordings` transcribes each one once and keeps the text ten minutes for a page that lost the
  answer; the sound goes as soon as it is text.
- **Once, and in its own field.** `spendTake` puts the words in and drops the take in one transaction, so two windows
  don't both write it. Each take has a `place`, and a mic is keyed by its own. Late words (`prompt`) aren't sent by
  themselves and don't take the focus.
- **A field that ends** calls `endPlace`: a new task's takes go along to the task, or away with Cancel. It waits for a
  recording that still runs as its mic leaves, by a lock the mic holds from the start until it saved (`saying`). A new
  chat's composer gets no word from Pi of the session made of its message, so `ComposerMic` tells it by three things: the
  field was emptied last, the chat is the next one shown, and its id, which begins with the time it was made, is no older.
  If Pi's ids change, what waits stays on the new chat's screen.
- **Whole or not at all:** `transcribe` names the number of parts, as a server-only Apply in the middle of the sending
  forgets the first ones. A take without a word in it fails too, so nothing goes without a press.
- **Leaving** (another chat, an Apply) ends the recording and saves it after the mic is gone, so a mic that is there by
  then hears of it by `TAKES_CAME`.
- "Try again" without a connection fires `online` on the window: Chord's connection loop takes that as a wake and
  connects at once. If it stops doing so, the press does nothing, and the loop's own pause (5 s at most) remains.
- **The transcriber** (`transcriber.mjs`) is a process under the machine's own Node, found through the login shell: Pi's
  own Node refuses native modules signed by others, and [transcribe-cpp](https://www.npmjs.com/package/transcribe-cpp)
  is one. It ends after ten minutes without a dictation; the next one starts it again.
- **The download** (`models.ts`) brings one of two models, pinned by commit, length and sha256, to its place in that
  cache. It runs in an object held from the plugin's start, so it outlives the page.
- **What it takes from others:** the download from read-aloud (`../read-aloud/download.ts`), the search for Node from
  limits (`../limits/programs.ts`), and `guarded` from projects (`../projects/wrap.tsx`). It builds only beside all
  three, so its tests load them as a repository (`repositoryOf`, which always has projects).
- **The models** are `*.gguf` files in the cache's `models--handy-computer--whisper-*` and `--parakeet-*` repositories.
  With none picked, the first found is used: the `large-v3-turbo` `Q8_0` first, then the other turbos, then the rest.
- **The mic in other plugins.** `DictationMic` (`contract.web.ts`) is the same mic as a component token: a plugin here
  imports it by relative path and puts it beside a field with `place` (the field's name for good), `insert` (the words, at
  its caret) and `focus`. A field that ends, as a new task's sheet does, calls `endPlace`. It draws
  nothing where this plugin is off or the person is no owner, so nobody needs to require it. Keep recording, model and
  preferences here; don't copy them.
- **Send by itself** (`AutoSend`) is the composer's mic's alone (`ComposerMic`): it submits the composer, or while the
  agent works presses the button of [send-modes](../send-modes/) (`[data-vantuh-send-modes] > button`), so Queue and
  Interrupt hold for a dictation too. `DictationMic` has no `send`.
  `test/auto-send.test.ts` checks this in a browser, only when asked
  (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`).
- **The microphone is on only while a button can stop it.** The browser may give it seconds after the press, so `start`
  keeps it only if its press is still the one in `asked`: a second press, a chat that is left and an Apply (both unmount
  the mic) clear that. A phone keeps the chat mounted behind another tab, so `usePaneShown` ends the take there.
  `test/microphone.test.ts` goes through each way out with a stand-in for the microphone; add a new one to it.
  `test/kept.test.ts` breaks the connection, the transcriber and the page at each point on the way to the words;
  `test/server.test.ts` does the server alone and runs with `npm test`.
- While it records, the mic keeps its recording look even if the model still loads.
