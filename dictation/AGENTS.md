# Building dictation

What it does for people is in `README.md`.

- **The path of a take.** The page resamples it to 16 kHz mono 16-bit PCM and sends it in parts of 150 kB
  (`Dictation.audio`), then asks for the text (`Dictation.transcribe`); the server joins the parts (32 MiB at most) and
  hands them to the transcriber. The model starts loading as the recording starts.
- **The transcriber** (`transcriber.mjs`) is a process under the machine's own Node, found through the login shell: Pi's
  own Node refuses native modules signed by others, and [transcribe-cpp](https://www.npmjs.com/package/transcribe-cpp)
  is one. It ends after ten minutes without a dictation; the next one starts it again.
- **The download** (`models.ts`) brings one of two models, pinned by commit, length and sha256, to its place in that
  cache. It runs in an object held from the plugin's start, so it outlives the page. `fetchFile` is read-aloud's
  (`../read-aloud/download.ts`): dictation builds only beside it, so the browser tests load both as a repository
  (`repositoryOf`).
- **The models** are `*.gguf` files in the cache's `models--handy-computer--whisper-*` and `--parakeet-*` repositories.
  With none picked, the first found is used: the `large-v3-turbo` `Q8_0` first, then the other turbos, then the rest.
- **The mic in other plugins.** `DictationMic` (`contract.web.ts`) is the same mic as a component token: a plugin here
  imports it by relative path and puts it beside a field with `insert` (the words, at its caret) and `focus`. It draws
  nothing where this plugin is off or the person is no owner, so nobody needs to require it. Keep recording, model and
  preferences here; don't copy them.
- **Send by itself** (`AutoSend`) is the composer's mic's alone (`ComposerMic`): it submits the composer, or while the
  agent works presses the button of [send-modes](../send-modes/) (`[data-vantuh-send-modes] > button`), so Queue and
  Interrupt hold for a dictation too. `DictationMic` has no `send`.
  `test/auto-send.test.ts` checks this in a browser, only when asked
  (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`).
- **The microphone is on only while a button can stop it.** The browser may give it seconds after the press, so `start`
  keeps it only if its press is still the one in `asked`: a second press, a chat that is left and an Apply (both unmount
  the mic) clear that. A phone keeps the chat mounted behind another tab, so `usePaneShown` ends the take there.
  `test/microphone.test.ts` goes through each way out with a stand-in for the microphone; add a new one to it.
- While it records, the mic keeps its recording look even if the model still loads.
