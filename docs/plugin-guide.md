# How we build plugins

For whoever makes a plugin here, or reviews one. It goes the way a plugin is made and ends with a
[checklist](#checklist-for-a-review).

It adds to Pi Roam's own docs and doesn't repeat them. *(Pi: `page.md`, "Phone and desktop")* names a file in
`node_modules/@earendil-works/pi-roam/docs/` ([on
GitHub](https://github.com/earendil-works/pi/tree/main/apps/roam/docs)) and a heading in it. Where two rules disagree,
Pi's win, then [ours](../README.md#how-i-want-pi-to-feel), then the community's. Everything named here was checked
against Pi Roam 1.12.0.

What is marked *(community)* comes mostly from Rui Carmo's [design
guide](https://rcarmo.github.io/pi-roam-plugins/design/) and
[rules](https://github.com/rcarmo/pi-roam-plugins/blob/main/AGENTS.md) for about 30 plugins, a little from
[Ultimate](https://github.com/HazAT/ultimate/tree/roam).

## 1. Is it a plugin?

- **Ask first whether Pi does it already:** a setting, a key in `keybindings.json`, instructions or a skill, an MCP
  server, a plugin that is there. The README's first lines have to say what one gets that Pi alone doesn't give.
- **One job.** It can be told in one sentence without "and also", and turned off alone. A second job is a second plugin.
- **Off means gone.** With the plugin off, Pi behaves as if it had never been there. Try it, and reload the page.
- **On by default,** as we install only what we use; the community ships all of them off. `"default": "off"` is for one
  that changes how one works, as [team](../team/) does.
- **When Pi learns to do it, ours goes.** A workaround says how to find that out.

A new one is a folder at the top, named `vantuh.<folder>` *(Pi: `plugins.md`, "The shape")*. The smallest to copy from
is [speed](../speed/). Choose one word if agents get tools from it: a dash reads as `_` in a tool's name. All plugins
share one `package.json`, so a new dependency asks for an install for every one of them; take one only when writing it
yourself would be worse.

## 2. Where it lives

Pick the place by what it is for *(community; the names are Pi's)*:

| It is | Place | With | Example |
| --- | --- | --- | --- |
| about the message or the conversation | the composer's footer, or beside Send | `composerPart` | [speed](../speed/web.tsx), [dictation](../dictation/web.tsx) |
| looked at beside a chat | a side pane of the session | `sidePart` | Pi's own Changes and Files |
| something people make, share and come back to | a thing with a view | `<plugin>Plugin.thing`, `thingPage` | [kanban](../kanban/contract.ts) |
| a rule for a project and all below it | a thing in Settings, `configuration: true` | `thingPage` | [bash-timeout](../bash-timeout/web.tsx) |
| one person's taste | their preferences | `preferenceView` | [limits](../limits/web.tsx) |
| across all projects | an app, with a tile on Home | `appView`, `homePart` | [projects](../projects/web.tsx) |
| a way to get somewhere | a command | `command`, `useCommand` | [rail-keys](../rail-keys/web.tsx) |
| at work on every page, mostly unseen | a page hold | `pageHold` | [finished](../finished/web.tsx) |

To change what Pi draws, take the first of these that works. The order is ours; the first two are Pi's *(Pi: `page.md`,
"Extending the page: three mechanisms"; every place is listed in `ui-extension-points.md`)*:

1. **Add at a place** Pi offers, or in the title bar (`TitleBarItem`). Nothing of Pi's is touched, and several plugins
   fit side by side.
2. **Replace a component,** and draw Pi's own one inside yours where it is handed to you (`BuiltIn`). Pi shows a single
   replacement of each, so a second plugin's would vanish. For a component another plugin of ours draws around too, use
   `wrapPart` in [`projects/wrap.tsx`](../projects/wrap.tsx).
3. **Read Pi's `data-` marks** from a stylesheet or a script, where Pi offers neither, as
   [rail-keys](../rail-keys/cursor.ts) does. An update may take a mark away, so the worst case has to be Pi's own look.
   Its class names break even sooner.

- **Looking changes nothing.** Opening a pane or a page starts no program, makes nothing and sends nothing; that takes a
  press on something that says so *(community)*.
- **Say it once.** Don't show what the screen already shows, a title too: a tab that names its pane is enough
  *(community)*.

## 3. What to build it from

Pi's controls come from `@earendil-works/pi-roam/v1/web`, Elanor's (Pi's design system) from
`@earendil-works/elanor-react`. Choose by what the control does, not by how it looks *(community)*:

| For | Use |
| --- | --- |
| an action | Elanor `Button`, or `IconButton` with an `aria-label` |
| rows of settings | `RowList` with `SwitchRow`, `PickRow`, `ValueRow`; `LimitRow` (`/v1/web/harness`) for a number |
| two to four choices, all in sight | Elanor `SegmentedControl` |
| a longer list to pick from | Elanor `Dropdown`, `SearchableDropdown` |
| a menu or a popover | `Menu`, `ContextMenu`, `Popover` from `/v1/web`, never Elanor's own: these close on Back and keep keys to themselves |
| a sheet or dialog | `SheetFrame`, `RowSheet`, with `useSheet` |
| "Are you sure?" | `ConfirmPopover` at the row, `ConfirmSheet` where there is no row |
| waiting | `pending` on the pressed button; `WorkingMark` (`/v1/web/transcript`) for data |
| nothing to show | Elanor `EmptyState`; `NotAvailable` for what one may not see; `ErrorLine` for a failure |
| a text several people or agents write at once | `TextEditor` with `useCollabText` |

- **Draw a control of your own only when you can name what these can't do,** and write that into its `AGENTS.md`.
- **Share code when a second plugin needs it, not before** *(community)*. The file stays with the plugin it belongs to
  and the other imports it by relative path, as [team](../team/beside-chat.ts) takes the layout of a session's page from
  panes-as-tabs. Each plugin gets a copy of its own at build, so a value kept in such a file is not shared *(Pi:
  `plugins.md`, "The shape")*.

## 4. State, data and errors

- **Loading, empty, refused and failed look different** *(community; Pi: `page.md`, "Holds: read, data, can")*. An empty
  list shown while it loads, or in place of an error, is a lie one acts on.
- **Show what Pi keeps up to date,** a held object or a list, not the answer to one call, stale with the next change.
  Where only a call can tell, ask again when something happens, as [branch](../branch/web.tsx) does.
- **A draft is not the saved state** *(community)*. Mark it as unsaved. A save names the version it began from and is
  refused when somebody saved meanwhile, and the draft stays: see `describe` in [kanban](../kanban/contract.ts).
- **What is half typed survives an Apply.** Each Apply draws the page anew and drops every component's state. Keep a
  draft in a page slot (`usePageSlot`) *(Pi: `page.md`, "A plugin apply: the page mounted anew")*.
- **A change names only what it changes.** Two people, or one agent's parallel calls, otherwise undo each other. No
  `setAll(list)`, but `switch(one)` *(Pi: `plugins.md`, "A kind")*.
- **One press, one act.** Calls go through `useAction`: `run` for a save or a delete, `overlap` where the latest wins,
  and one `useAction` per row *(Pi: `page.md`, "`run`, `overlap`, and one action per control")*. An answer that comes
  late doesn't close or open what is shown by then *(Pi: `page.md`, "Footguns")*, and an act that failed halfway can be
  pressed again.
- **An old number says how old it is, a missing one isn't zero** *(community)*. [limits](../limits/) keeps its last
  reading on the screen, with its age.
- **An error is said where the person is looking,** not behind an open sheet, in words that tell what to do next.
  Nothing is swallowed: an empty `catch` has a comment why that is right, and a failure nobody waits for goes to
  `reportError`.
- **A list that shows only its first part says so,** or loads the rest.
- **Stored data changes only by a new version with a migration,** and a test that opens the old store *(Pi: `data.md`)*.
  Rows kept for a session go when it is deleted (`SessionRemoved`), and stay when it is archived.

## 5. Keyboard, phone and looks

- **A key is a command** (`useCommand`), so one can bind, change and find it. We give it no key of its own; the README
  shows the line for `keybindings.json`. Keys inside a field or a list are heard on that element. Pi allows no key
  listener on the window or the document *(Pi: `page.md`, "Commands and keys")*. One of ours needs its reason in
  `AGENTS.md`. It leaves alone what was handled already, what is typed into a field, and everything while a dialog or
  menu is open, as [`escape.ts`](../projects/escape.ts) does. On a phone Pi's closed sidebar counts as
  a dialog, so there it never acts.
- **Everything works without a mouse:** dragging has a second way, icons have names, nothing appears only on hover.
  Escape closes what is on top, and the focus goes back to where it came from. If that row is gone, to the next one or a
  heading *(community; Pi: `page.md`, "Phone and desktop")*. A button near the message field doesn't take the focus from
  it.
- **The phone has its own form below 48rem** (`useNarrowViewport()`); a narrow pane on a desktop is styled with
  `@container` *(Pi: `page.md`, "Phone and desktop")*. Things to press are at least 24 by 24 px. On touch a field's
  letters are 16px, or iOS zooms in.
- **In a chat on an iPhone nothing changes its height above the reader by itself.** Safari keeps what one reads in place
  only while the list stands still, not under a finger nor in a glide, and a chat that jumps is worse than a row that is
  missing. So keep the room from the start, or let what comes late wait for the list's rest with
  [`useAtRest`](../projects/at-rest.ts), as [pictures](../pictures/AGENTS.md) does. What goes and comes back keeps its room
  meanwhile, as the [team's card](../team/AGENTS.md). Make no size container (`container-type`) in a row, ask the chat's
  width instead: one of ours had Safari lose the place by screens. And never write a scroll position in there: Pi Roam's
  list does that, and Safari drops it or stops the flick.
- **Colours, spaces and letters are Elanor's tokens** (`var(--semantic-…)`), so [theme](../theme/) and both schemes
  work. Fixed colours belong to theme, and where a colour carries the meaning, as the [projects'](../projects/).
- **Quiet.** A colour tells projects apart or says how something is doing, and a shape or a word says it too. Amber only
  means "this waits for you", a green square only "finished, to be read". With reduced motion nothing moves.
- **Try both schemes, wide and at phone width,** and switch the scheme while you write in a field: the focus and the
  text have to stay *(community)*.
- **What one may want to copy can be selected.** Pi turns selection off, so content turns it on, with
  `-webkit-user-select: text` beside `user-select: text`, or it can't be selected in Safari and on an iPhone *(Pi:
  `page.md`, "The look: Elanor, tokens, Max's specs")*.

## 6. The server, rights and the world outside

- **Pi decides who may do what,** by a kind's ticks or an object's admission. Code of yours checks only what it reaches
  beyond that, a machine or another session, and at each call, as `repositoryAt` in [branch](../branch/server.ts) does
  *(Pi: `plugins.md`, "Serving it: the store and `thingServer`")*.
- **A secret stays on the server:** no token in what a page gets, an error, a log or a program's arguments; one we keep
  lies in Pi's vault or a file only its owner can read. [limits](../limits/AGENTS.md) sends the page percentages.
- **What comes from a page, an agent or a program is only input.** Its schema has bounds. It never becomes part of a
  shell line, or an option because it starts with `-`. A folder is placed with `placedFolder` before it is stored or
  compared. An address to send to is on a list, as in [push](../push/store.ts).
- **A program we start** runs without a shell and has a time limit, or ends by itself when idle and with Pi. It doesn't
  get Pi's environment. A file we download to run or load is pinned by its sha256, as in
  [read-aloud](../read-aloud/AGENTS.md).
- **What leaves the machine is said in the README.** A service that refuses is left alone for a while, as in
  [web-search](../web-search/AGENTS.md).
- **What isn't shown costs nothing:** it isn't read or polled. A list several parts need is held once.

## 7. Agents

- **Tools only where they are of use.** Each one offered directly costs tokens in every request. Kanban withholds its
  tools where no board reaches the session; a set of tools gets a switch per place, as
  [web-search](../web-search/worker.ts) has *(Pi: `harness.md`, "Agent tools: every tool set switchable")*.
- **A tool explains itself:** what it changes, where each id comes from, and in an error the way out. One tool does one
  thing. The right is checked at the call, not when the tool was offered *(Pi: `harness.md`, "Tools")*.
- **What is a person's to decide stays theirs:** starting work, sending, merging. The rights or the call say so, not
  only the prompt: [kanban](../kanban/dispatch.ts) refuses "Take into work" to any agent.
- **A section of the prompt changes only when what it tells changes** *(Pi: `harness.md`, "Prompt sections")*, so no
  time and nothing that is new at each turn. With each change some providers read the whole conversation anew, at full
  price, so what changes often is better a message, or a tool's answer *(community)*.
- **A plugin writes to a chat only what a person can foresee:** they pressed something that says so, or turned it on,
  and the message shows what it is. Before something is sent from a pane, show exactly what will go *(community)*.

## 8. Beside the others, and through updates

- **`requires` names what the plugin can't work without** at all. Everything else may be off, one of ours too, and the
  plugin still makes sense. To talk to another one, use a small file with one declaration, a component, a registry or a
  page slot: [`dictation/contract.web.ts`](../dictation/contract.web.ts), [`kanban/takers.ts`](../kanban/takers.ts).
- **Names others can meet carry the plugin's:** `<plugin>Plugin.id("…")`, and `data-vantuh-…` for marks.
- **Every component handed to Pi stands in an error boundary:** in the sidebar, the composer, a side pane, on Home, in a
  tool's card, a question's form, a thing's page or in place of Pi's. Pi has one only around the page's whole view, a
  modal route, a page hold and a preference's row or section, so elsewhere one mistake takes all of Coding off the
  screen. Give Pi `guarded("speed", Speed)` instead of `Speed`, from [`projects/wrap.tsx`](../projects/wrap.tsx);
  `wrapPart` has it already *(community: Ultimate)*.
  - What throws is gone until it is mounted anew, and Pi's plugin errors name its plugin. If it would be missed, give a
    stand-in as the third argument: Pi's own part, or `Stopped` for a page or a form, which says that it stopped.
  - It can't catch what Pi calls as a function while it draws (a tool card's `describe`), so keep those plain.
  - A plugin that imports from another folder builds only beside it, so its browser test loads it with `repositoryOf`
    from [`projects/test/repository.ts`](../projects/test/repository.ts).
  - `projects/test/net.test.ts` reads every `web.tsx` and fails at a component without it. A new place in which Pi has
    a boundary of its own goes into its list.
- **An Apply leaves nothing of the old code running.** Listeners, timers and observers start in an effect or with
  `self.open`, and stop there. Nothing at a file's top level goes on by itself *(Pi: `plugins.md`, "The shared rules")*.
- **A long chat streams a word at a time, so watching the page stays cheap** *(community)*. An observer watches as
  little as it can and looks at what changed, not at everything again. In a stylesheet `:has()` stands on a small, named
  element, not on `:root` or `body`
  ([why](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/:has#performance_considerations)).
- **What hangs on Pi's insides is written down** in the plugin's `AGENTS.md`: each mark, copied piece or stored shape,
  and what one sees once it is gone. "The card that asks" in [theme](../theme/AGENTS.md) is the example. A browser test
  looks at it, and runs after every update of Pi.

## 9. Trying and testing

| Command | What it does |
| --- | --- |
| `npm run check` | types, Biome (`npm run format` first), `pi-roam plugin check`. Its warnings about dashes in names and about `exports` are expected. If it says your Node is too old, put a newer one first on the `PATH` |
| `npm test` | every `*/test/*.test.ts` but the browser tests, about a minute; not a `.test.tsx`, of which we have none; they need `@testing-library/dom` first *(Pi: `testing.md`, "Commands")* |
| `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh node --test --test-concurrency=1 <files>` | browser tests: only the files you need, one at a time |

[`quiet-chromium.sh`](../projects/test/quiet-chromium.sh) starts the Chromium that Playwright downloaded, without sound.
Started as it is, its tones come out of the speakers of whoever works on that machine.

**A test that fails now and then** didn't wait for something. Find out what, by a delay at the place you suspect (most often
between measuring where a thing is and pressing there) or with `PI_ROAM_PAGE_SLOWDOWN=6`, and wait for that, never longer.

- `settled` sees what moves inside the element it names, not that the whole around it still moves. Name that whole, and
  open a phone's sidebar with `openDrawer` from [`projects/test/drawer.ts`](../projects/test/drawer.ts).
- What is on the screen may not be done: a question is read again as it comes into its session's chat, and drops a press
  meanwhile (`placed` in `team/test/world.ts`).
- A session's worker leaves after 0.3 seconds at rest on a test server, after 5 minutes in life. A call that comes in
  just then fails with "the link closed": code that has to get through sends it once more, under the same id.

**Scrolling on an iPhone** shows only in Safari itself, as Chromium keeps the reader's place where Safari doesn't. It can be
measured without a window, in a simulator of your own (`xcrun simctl create`, `bootstatus -b`, at the end `delete`; its
start is the heaviest part):

- A UI test made with Xcode moves real fingers, with a glide: `press(forDuration:thenDragTo:withVelocity:thenHoldForDuration:)`
  on Safari's `XCUIApplication`, started by `xcodebuild test-without-building`. It waits for the glide's end between two
  drags; fingers that follow faster need XCTest's private `XCPointerEventPath` and `XCSynthesizedEventRecord`. Have it ask
  a small server for its next gesture, so that one start serves a whole day.
- A proxy before a `testServer` signs the page in, adds a script to it, and can cut its WebSocket, as a phone does in the
  lift. The script logs at each frame the scroll position, each row's height and how far an element in the middle moved.
  A jump is a frame in which that moves otherwise than in the frames around it.
- Build the chat as it is in life (pictures, answered cards, answers of several screens): in a short one little jumps. Then
  take one thing away at a time, a stylesheet with `link.disabled`.

- **Test the main path and each bug that really happened,** with the cheapest kind that can prove it: a function alone,
  a server, an agent with a scripted model, a browser last *(Pi: `testing.md`, "Which test")*. Break the line once and
  see the test fail. Where rights or money are at stake, also test who is refused, a second press, and an answer that
  comes late *(community)*.
- **Try the rest once by hand:** on and off, wide and narrow, both schemes, an Apply with the page open. Never on a Pi
  somebody works on, and with made-up data.

## 10. Texts and docs

- **`README.md` is for people:** what one gets, how to use it, and under "Limits" what it can't do. Pi shows it on the
  Plugins page, where raw HTML appears as text and only web addresses are links, so it has to be understood without its
  pictures and relative links.
- **`AGENTS.md` is for whoever changes the plugin:** what the code can't say, so reasons, traps and what it leans on.
- **`docs/<topic>.md` is for more,** when one of these gets too long. Agents find it, as the README, with Pi's docs
  tools. The community wants an agent guide in every plugin; we, where the tools' own words fall short.
- **Texts on the screen are in `messages.ts`,** in Pi's words: sentence case, "Global", Delete against Remove *(Pi:
  `names.md`, "English on the page")*.

We left with the community what serves a catalogue for strangers: its icons, cards, colours and fonts, versions,
changelogs and npm for each plugin. Also a `shared/` folder, panes that agents open and close, and its "Send to agent"
preview.

## Checklist for a review

Read the plugin's `README.md` and `AGENTS.md`, then its code from the server to the page, and look at it on a screen.
Answer with yes, no, "doesn't apply" or "not checked" and why. One half that fails makes it a no, and so does a limit
the docs admit; say that it is known. A no names the file and line and what a person will notice. The number in brackets
is the part above; **P** is Pi's rule, **C** the community's, **O** our own.

**Serious: data, rights, a broken screen**

1. Every call that reaches a machine, another session or another thing checks the caller's right there and then. (6, P)
2. No secret reaches the page, an error, a log or a program's arguments, or lies where others can read it. (6, P)
3. Input from pages, agents and programs has bounds, and never becomes shell text, an option, a folder not placed or an
   address on no list. (6, O)
4. Deciding, sending and merging are kept from agents by rights or by the call, not only by words in a prompt. (7, O)
5. A change touches only what it names. A save over somebody's newer one is refused by the server, and the page replaces
   the newer one only after the person was told of it and saves again. (4, P)
6. Typed text survives an Apply (it is in a page slot), a refusal and a closed sheet. (4, P)
7. Stored data has a version, and each change of its shape in the git log came with a migration and a test. (4, P)
8. Every part put inside somebody else's view stands in an error boundary. (8, C)
9. Every listener, timer, observer and program stops at an Apply or with Pi. (8, P)
10. With it off, Pi is as without it. It works with any other plugin off that `requires` doesn't name. (1, 8, O)

**What people meet**

11. It does one job, and one that Pi doesn't do by now. (1, O)
12. Opening or looking at it starts, makes and sends nothing. (2, C)
13. Loading, empty, refused and failed can be told apart. Pi does it for what a view of ours `read`s itself. (4, P)
14. Every failure is said where the person is looking, with what to do; no empty `catch` without its reason. (4, O)
15. A double press acts once, rows don't block each other, a late answer or timer doesn't close or open what is shown by
    then, and what failed halfway can be pressed again. (4, P)
16. Everything can be done with the keyboard, and the focus comes back after closing or deleting. (5, P)
17. Keys are commands, or heard on their own element. A listener on the window or document has its reason in
    `AGENTS.md`, and leaves handled keys, fields and dialogs alone. (5, P)
18. On a phone nothing needs hovering or dragging, targets have 24 px and fields 16px letters. (5, P)
19. It is right in light and dark, with Elanor's tokens alone or a reason for each fixed colour. (5, P)
20. Colour is never the only sign, amber means "waits for you", and nothing is said twice. (2, 5, O)
21. What one may want to copy can be selected, in Safari too. (5, P)

**How it is built**

22. It uses Pi's and Elanor's controls; each control of its own has its reason in `AGENTS.md`. (3, P)
23. It takes the first way in part 2 that works; two of our plugins replace one component only by `wrapPart`. (2, O)
24. Each mark, class and stored shape of Pi's in the code is listed in `AGENTS.md`, with what one sees when it breaks,
    and a browser test covers it. (8, O)
25. A prompt section changes only when what it tells changes; tools are withheld where they are of no use. (7, P)
26. What isn't shown isn't read or polled, or it says why; `:has()` and observers are kept small. (6, 8, C)
27. The main path and past bugs have tests, here or in another plugin (say which browser tests you ran), and `npm run
    check` and `npm test` pass. (9, O)
28. The README says what it does, its limits and what leaves the machine. (6, 10, O)
