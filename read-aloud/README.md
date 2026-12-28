# Read aloud

Listen to an answer instead of reading it. A speaker beside Copy and Quote reads the whole answer in Ukrainian or
English. The voice is made on your own machine, so no text goes to a speech service.

## Use

- Press the speaker under an answer to hear it, again to stop. One answer is read at a time. Leaving the chat stops it.
- **The first press asks before it downloads anything:** 400 MB of voices, once, under a licence you accept there. The
  download goes on with the sheet closed, and after a break in the connection where it stopped. Press the speaker again
  when it is done.
- Code blocks and tables are left out. A link is read by its words, a bare address as "link".
- **Your settings → Preferences → Read aloud** has the language, the speed, one of ten voices and a speaker that plays a
  sample of them. Detect, the default, reads each sentence in its own language. The speed is a slider
  from 0.8 to 2; what is being read follows it as you drag.

## Limits

- **Only for the Pi's owner**, and only where Pi runs on macOS or Linux. It was tried on a Mac with Apple silicon.
- Detect goes by letters alone: a sentence with any Cyrillic letter is read as Ukrainian. English terms in a Ukrainian
  sentence are said with a Ukrainian accent.
- The first answer after a pause starts about a second later. The voices take about 280 MB of memory and go ten minutes
  after the last reading.
- To free the disk, turn the plugin off and delete `vantuh.read-aloud` in the Pi's cache folder.

The voices are [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) by Supertone, under OpenRAIL-M. Its use
restrictions bind whoever uses them: among others, say that a machine speaks where you publish the speech. They are said
by `pi-speech` of [pi-roam-voice](https://github.com/badlogic/pi-roam-voice), which this plugin runs on its own; you don't
need that plugin. If you want to talk with the agent rather than listen to it, install that one.

## Credits

- The idea, how an answer is cut into what is worth hearing, and the way one reading takes over from another come from
  `aloud` of [Ultimate](https://github.com/HazAT/ultimate/tree/roam/plugins/aloud) by Daniel Griesser.
- The speech server, how it is started and checked, and the words of the licence sheet come from
  [pi-roam-voice](https://github.com/badlogic/pi-roam-voice) by Mario Zechner.

Both are under the MIT License: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
