# Building kanban

What it does for people is in `README.md`.

## The board

- Kind `vantuh.kanban.board`, an `override` kind: a second one in the same place is refused, and a place below sees the
  nearest one above it.
- Tasks live in the board, not as things of their own: the rail shows the board alone, and Done is a column, not a
  place. A task is a title, a column (`todo`, `doing`, `review`, `done`), a versioned Markdown description, its
  attachments and the session working on it. They are in Pi's store, not in git.
- **Take into work** (`dispatch.ts`) makes the session where the board lives as the person who pressed it, links the
  task to it, moves it to `doing` and sends the first message in their name. Pressing twice makes no second one.
- **Who takes the cards instead** is another plugin's to say, by a declaration of its own copy of two small files, so
  nothing here imports from it (`../team` names its Main): `takers.ts`, a registry on the server, answers for the person
  who pressed with a session and what it is told; `takers.web.ts`, a page slot by the board's place, gives the button its
  name. The server alone decides: the slot only says what it will do. Nothing is stored: a task is with the taker while
  its session is the taker's, and is free for them again in `todo`.
- **A taker is told first, then the task is linked,** under an id made of the task's `movedAt`: pressing again after a
  failure sends nothing twice, and `link` leaves the column alone when the taker moved the task already.
- **The taker's work on a task** meets the board in the same two files. `TakenCards` in `takers.ts` lets its server move a
  task by itself: only from the columns it names, never a task moved after the event it moves it for, and with that
  event's time as `movedAt`, so a late or repeated call undoes nothing a person did. `WorkSlot` in `takers.web.ts` tells the
  page, by the task, how each piece of work stands, in the taker's own words. The board stores none of it; `work.tsx`
  draws it. While all of it is over and the task still in progress, the card says whom it is with instead: it is theirs to
  say what comes next.
- **A deleted session** (`SessionRemoved`) leaves its tasks unlinked. An archived one keeps them.
- **Descriptions are versioned:** a person's save names the version it started from and is refused when it changed
  meanwhile. Agents edit with exact replacements, which need no version.
- **What is being written** is in `BoardScreen`'s state (`web.tsx`), so it goes when the board unmounts.
- **A task's link** is the board's address with the task's id after it (`task-route.ts`). It opens the task over the
  board, whose own address stays, so a reload shows the board alone.
- **The phone** (`phone.tsx`) starts below 48rem.
- **Looks:** Elanor's design tokens alone, so the theme in effect restyles it as the rest of Pi.

## Attachments

- The bytes are files in Pi's data directory (`vantuh.kanban/attachments/<board>/<attachment id>`, `files.ts`), not
  rows: pictures would soon outweigh the store. Pi's backup copies stores alone.
- They travel in 512 KiB pieces (`transfer.ts`), as a page's link closes on a message above 1 MiB. An upload lives in
  its page; an unfinished one is cleared at the next file attached a day later. Agents see only whole ones.
- A PNG, JPEG or WebP with a side over 2000 px (Pi's default limit for a model's pictures) is redrawn in the browser: a
  JPEG as JPEG, the others as WebP, or PNG where the browser writes no WebP. When that isn't smaller the original goes.
- **An agent's** (`local-file.ts`) is read by its worker from the machine the conversation works on, opened with
  `noFollow`: a link somebody laid could lead to a file nobody meant to show. The worker's own picture library shrinks
  it. That writes no WebP but a PNG, which is seldom smaller, so most large WebPs stay as they are. `byAgent` comes
  from who calls the server, never from what it says. The page shows such a file only once it is whole, as nobody
  watches it come.
- **What a file is** the server tells by its first bytes (`picture.ts`): the four usual pictures alone, so no other file
  passes for one. All others keep the type they came with.
- **Nothing in a file runs in Pi's page:** its bytes become a blob URL that only an `<img>` and a download ever load, and a
  blob opened elsewhere keeps the page's CSP. The browser test in `../team/test/cards.test.ts` attaches an SVG with a script.

## For agents

- The kind's harness part withholds its tools (`kindTools: "withheld"`) and gives no prompt section while the session's
  agents hold no board: a project without one costs the agent nothing.
- **Prompt section** `kanban`: each board held (name and id), its open tasks (not Done; at most 30, then a count), one
  line each with id and column, and how many are done. First the tasks linked to this very session, in `doing` or
  `review`: one, or many where it is a taker's.
- **Tools** (`vantuh__kanban__board`, behind code mode): `list({ board })`, `read({ board, task })`,
  `attachment({ board, attachment })`, `attach({ board, task, path, name? })`, `add({ board, title, column?, description? })`,
  `update({ board, task, title?, column? })`, `edit({ board, task, edits })`, `write({ board, task, markdown, version })`,
  `remove({ board, task })`.
- That agents stop at `review` and a person moves a task to `done` is only what the prompt section tells them: `update`
  and `add` take any column.
- `attachment` writes the board's copy into the session's folder in the uploads folder of the agent's machine and
  answers its path. It and `attach` need a machine.

## Who may

Read (Viewer) sees tasks and attachments. Write (Participant) adds, moves, describes and deletes them: a session's
agents reach their project's board at Participant through their session. Take into work needs Participant and Make where
the board lives (with a taker, what that one asks for), and is refused to agents at any role. Making a board needs Editor
where it is made.

## Tests

The server, dispatch and harness tests run a real test server, the last two with a faux model; `test/harness.test.ts`
covers the agents' tools and prompt section, `test/attach.test.ts` what gets onto a task from an agent's machine, and
that an older store opens. A board beside a team is tested in `../team/test/cards.test.ts`. The mic is
`../dictation`'s component token (`contract.web.ts`) and the amber number `../projects/asking.tsx`, so this plugin
builds only within the repository.
