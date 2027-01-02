# Building memory

What it does for people is in `README.md`.

- **Words:** the *memory* is the thing, a *note* is one entry in it. Agents read "a memory" for a note: their tools' words
  are Ultimate's, kept so that a newer version can be compared.
- **Files:** `contract.ts` (the thing, its notes, their limits), `store.ts` and `note-ops.ts` (rows, and the rules for a
  change), `keepers.ts` (what another plugin's server may say and do), `server.ts` (who may what), `worker.ts` with
  `section.ts`, `tools.ts` and `placed-note.ts` (what an agent gets), `web.tsx` with `screen.tsx` (the page).
- **Whose it is:** Pi hands a thing to every place below its own. So `server.ts` asks whether the calling session stands right
  in the memory's project, and gives all others `null` in place of the lines; `worker.ts` takes only the one that is one step
  up (`depth`). An agent may not ask for its own project (`ThingPlace` refuses it), so `Standing`, an object of the server's own,
  does.
- **Who writes** is decided on the server, at each call. It sees the session alone: that a subagent doesn't write rests on the
  tools' `scope: "main"` in the worker.
- **Another plugin's keeper:** `../team` contributes its Main to the registry `Keepers`. Nothing here
  imports from it, and only `section.ts` knows its name: for the notes it wrote before the memory was a plugin of its own. With that plugin off the registry is empty, and every session of the project writes.
- **`GivenMemory`** makes a project's memory with notes that are there from its first moment. An agent that met it empty and
  heard of them later would be told of each as new.
- **Why it isn't Pi's Instructions** (`plugins/prompt`): those stand in the prompt whole, for every place below too, and each
  change of them has the provider read the whole conversation again, for time and money. So here the instructions hold one
  line per note as the model first read them (`section.ts`), and what changed since goes in front of the next message.
- **What the model knows** is read off the conversation (`untold`): the index in its instructions, and over it every change it
  was told of and still sees. A change counts more than an index written after it, as a compaction and some providers put
  the instructions before it. So another text above the list is safe to ship: open sessions get the index anew, once, and
  hear only of what contradicts an older note. The section is called `project_memory`, as when it was `../team`'s, whose index it takes the place of; the changes `../team` told of then count too.
- **`placed-note.ts` and `hidden-note.tsx` are used by `../team` too**, which tells its Main how the project stands. Two notes
  can stand before one message, so a note is placed before what the model would read by then (`contributions`), not
  before the message as it was sent. Pi Roam keeps only the newest such edit.
- **An entry kind needs a renderer** (`entryRenderer` in `web.tsx`), also one people shouldn't see: without it the chat draws
  an empty message by "Someone".
- **The list carries lines, never texts:** every agent and page holds it. The page reads a text when it is unfolded or
  copied, and again when its line's `updated` changes.
- `page.module.css` is the Team page's too.

## Tests

`test/server.test.ts`: who may read and write, and the rules for a change. `test/section.test.ts`: which changes a
model is told of. `test/agents.test.ts`: what sessions, a subagent and a session below get, with scripted models.
`test/page.test.ts`: the page, the row and + New in a browser (`PI_ROAM_BROWSER_TESTS=1
CHROMIUM_BIN=projects/test/quiet-chromium.sh`; `MEMORY_PICTURES` names a folder for pictures). The two plugins
together, and the notes from the time before this one, are in `../team/test/memory.test.ts`.
