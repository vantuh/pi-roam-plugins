# Building team

What it does for people is in `README.md`; how the code hangs together, with every file, in
[`docs/how-it-works.md`](docs/how-it-works.md).

## The parts

- Top folder: the three ways in (`server.ts`, `worker.ts`, `web.tsx`) and what all parts share.
- `store/`: the tables and every write.
- `tasks/`: a task's life, a file for each step: what an agent asks for, and the job that does it.
- `landing/`: git, the checks, moving the target.
- `sessions/`: telling, asking, stopping and archiving sessions.
- `agents/`: what a session's agents read, and their tools.
- `page/`: the Team page and the two questions.
- `sidebar/`: Main, the coordinators and the groups in the sidebar.

## Rules

- **One word for one thing,** the same in the code, on the page and in the guide; its list of words is at the end of
  `docs/how-it-works.md`. Older words live on where they are stored or where agents and a version before read them: tables
  and columns, methods of `TeamKind` and `TeamStore`, message keys, page slots, tools' names. Those are never renamed.
- **A task's state is the only truth.** A job reads its row, does a step that can be repeated, and writes the next state
  with the one it expects. A crash or a reload runs the step again; never keep progress in memory. `restingSince` and
  `talks` are the exceptions: without them Main hears of a stop later, and a chat is read once more.
- **Whether a coordinator talks with a person** is read off its chat (`wasAskedByPerson`), which starts its worker, so once
  for each of its answers. The last input counts. A helper's report is passed over, as it goes on with what was asked
  before it: after a person's message it is a talk still, after the brief it is none. A question card that was
  withdrawn or ran out is passed over too (`status` in the entry's data). The answer to one has no author in Pi Roam's
  entries; if it gets the person's, such a coordinator would no longer count as stopped. A chat that can't be read counts
  as no talk: better told of a talk than never of a stop.
- **What a session is told** goes into `reports` with the state change, in one transaction, and is sent from there under a
  stable id, so nothing is lost or said twice.
- **The review is tied to the code, not the commit:** `fingerprintOf` is git's patch id of what the branch changes outside
  texts and pictures. Merging the target in keeps it, unless lines close to the change are others then. The server knows
  only the session, so the worker refuses the `verdict` tool in the coordinator's own conversation.
- **A question is raised as the session's worker** (`askPeople`), since only that gives a card in the chat and can be
  withdrawn. Its key makes a repeated raise the same request.
- **The question's look:** the form in `page/questions.tsx` has to do without `../theme`, which frames the card and styles
  the buttons by `data-team-question`, `data-team-keys` and `data-team-given`. The answer's line reads the request once
  more (`useRequest`) for who and when. Pi Roam's own "Answered by …" (`data-request-settled`, right before the form) is
  hidden from the start: a line that goes later moves the chat. If Pi Roam changes that, the name stands there twice.
  Nothing above the buttons may come late and move them away from under a finger: "Open changes" keeps its room, unseen,
  until it is known whether it can be offered.
- **The card keeps its height** (`page/steady-card.tsx`, around Pi Roam's `RequestCard`, so for every agent's question).
  Pi Roam takes a card's words away until it has read the question again: all of them when the page connects again, an
  answered one's form whenever any question changes or a session is made, named or moved anywhere, the title at the latter.
  A card of 1,700px was 54px high for that moment, and the chat on an iPhone stood at its other end after it. So the card
  has its last whole height as its least one, all the time: set as the words go, or by `:has()`, it came too late, as
  Safari had laid the list out and scrolled already. The first words of a card above the reader wait for the list's rest
  (`../projects/at-rest.ts`). While the page has no connection the card is as high as before, but empty: what it says is
  Pi Roam's to show. So it is too where that read fails or the question is gone, until the chat is opened anew or the next
  read works: rare, and giving the room back would be the jump again.
  It leans on the card being the one element `RequestCard` draws, its title an `h3` one step below it and our form right in
  it. If Pi Roam changes that, cards shrink again or stay too high. Once it keeps the words itself, the file can go.
- **"Open changes" shows the checked commit, not the branch:** Pi Roam's git backend compares with `origin/main` and takes a
  range from the commit before its first, so it would show unpushed commits and what a merge brought. `tasks/asked-change.ts`
  is a backend beside it (`VcsBackends`), of a higher priority, for the worktrees of tasks that are asked about: it names
  `merged` as the only revision and leaves the reading to the backend called `git`. The page offers the link only when
  the pane's own answer (`Vcs.stack`) names ours as its `backend`; that covers rights and plugins that are off. If Pi
  Roam changes any of this, the link is gone and the question works on.
- **The Changes pane is read once and kept,** so the link first presses its Refresh (`data-vcs-refresh` in
  `data-coding-session`). Without those marks a pane that was open before shows what it read then. With panes-as-tabs on
  (its entry in `SessionParts`) it also puts the pane beside the chat, by `beside-chat.ts` as for a subagent.
- **`submit` while a person is asked** takes the question back first and then looks whether it was answered: a yes given in
  that moment wins.
- **The memory is `../memory`'s,** which this plugin uses and which knows nothing of it. Here are three things alone:
  `server.ts` says that Main keeps the project's memory (`Keepers`); `tasks/give-memory.ts` has it made, once for each
  team; `prompts.ts` names its tools to Main, only where the project has one.
- **Main's notes from before that** are in the table `memories` still, for the version before, should somebody go back to it.
  `moved-notes` says up to when they were handed over, so notes that version writes meanwhile come over later, and one
  forgotten since doesn't come back. `memory`, `readMemories`, `forget` and `remember` stay in `TeamKind` for a page or a worker
  from before: the first shows the old notes, as an empty list would have Main told that all are gone. Once every Pi has
  run this version, these four can go (by an `evolve`), and so can the table `memories`. `moved-notes` stays: it also says
  that a team's memory was made once, so that one somebody deleted isn't made again.
- **A model on the Team page is saved at once,** apart from the landing settings, whose form keeps what is typed: it starts
  anew only when a saved landing setting changes. A change names its role alone; `null` takes the choice away.
- **A card is given as the person who presses:** `use.open` and their Send in Main's session decide, else the board makes
  a session as without a team. The button knows of `use` alone, so somebody kept out of Main's session reads "Give to
  Main" all the same: the page can't tell that from an archived Main. What Main has to know of cards stands in the
  message and at `card` of its tool `start`, not in its prompt.
- **A task may be for a card** (`board` and `card` in its row, never changed later). How the card stands is read off those
  tasks, here and nowhere else: `sidebar/cards.tsx` tells the open page, `tasks/follow-card.ts` moves the card. That does so
  once for a task's start and once for its end (`followed` in the row says how far), and the board refuses what a later
  move has overtaken, so a job that is cut off or late undoes nothing. To Review it goes from In progress alone: put
  elsewhere while the work went on, it stays. Any other move is Main's or a person's.
- **While the kanban plugin is off** its cards wait (`cardsNow`): the job tries again every 15 seconds and reports nothing.
- **Prompts are constant texts** by role and task: a section that changes has the provider read the whole chat anew. What
  changes comes as a note.
- **An entry kind of the plugin needs a renderer** (`entryRenderer` in `web.tsx`), also one people shouldn't see: without
  it the chat draws an empty message by "Someone".
- **Nothing is deleted that isn't on the target.** A worktree stays with uncommitted changes, off its branch, or when git
  can't read it; a branch stays when it is ahead, after a landing when its tip isn't the submitted commit. In doubt, keep.
- **A task keeps the folder it started in.** The project's settings may name another repository by now.
- **An error in the lander goes to the coordinator** as a refusal. Retried by itself it would hold up every other task.
- **The tree's groups are no workspaces.** `sidebar/rail.tsx` gives the coding rail a model whose levels have more rows,
  inert so the rail reads nothing of them and always asks for the level below: a session's subagents, right after its row,
  and the two groups, before the project's own places. What a row stands for is found by the identity of its `path`,
  which the rail hands on. A session's row is a copy of the rail's own object, kept while that one is, so Pinned draws
  the same session as ever.
  Whose session it is comes from the team's `main` and `tasks` (`sidebar/teams.ts`); a team that can't be read leaves the
  list as Pi Roam's.
- **A row that can't be drawn must not hide those below it:** then `ReportBroken` gives the whole rail Pi Roam's own model back.
- **What is held for the sidebar:** each team's `main` and `tasks` (`useTeams`; `sidebar/mains.tsx` shares that hold
  and keeps it for the page's life); the Inbox once, and once more while a task is for a card (`sidebar/cards.tsx`);
  and the `subagents` list of Main, of every coordinator at work and of each finished one whose row shows. Never those
  of "Other sessions": their own status says enough. The server reads these lists, no session wakes.
- **A task that is over is silent:** `overSessions` in `sidebar/teams.ts` says which sessions, `TeamRailRow` draws their rows
  as of sessions at rest, and `sidebar/silent.tsx` names them to the projects plugin, for its rows, list and dashboard.
- **The amber number on a session's row** is `../projects/asking.tsx`, by the rail model's `look`, and counts its subagents'
  questions too. `sidebar/rail.tsx` and `sidebar/members.tsx` draw only a folded group's and a subagent's.
- **A row's end** is laid out by `../projects/row-end.module.css`, never by a rule of its own, or it leaves the column of
  Pi Roam's rows.
- **A subagent opens by its address** (`~side/pi.subagents.pane/<conversation>`), and just before by a write to the
  session's stored area (`beside-chat.ts`, `../panes-as-tabs/area.ts`) that puts its tab into the chat's group. Without
  that write Pi Roam makes a split, which is what a new name of the slot would leave; a new version must be followed
  there.
- `data-vantuh-helper` (`<session>:<conversation>`) is read by `../rail-keys`.
- **Never replace a rail token directly:** `../projects/wrap.tsx` draws every plugin of ours around it, in plugin order.
- Texts from Ultimate keep its words where the plugin works the same, so that a newer version can be compared.

## Tests

`test/landing.test.ts` and `test/safety.test.ts` run the server with real git; `test/limits.test.ts` moves the clock on
for the time limits of commands, and looks at pipes; `test/stops.test.ts` moves it on for coordinators that stopped or talk
with a person; `test/agents.test.ts` has scripted models go the whole way through the real tools and
prompts; `test/cards.test.ts` has this plugin beside `../kanban`, in a browser too; `test/store.test.ts` opens an older
store; `test/models.test.ts` chooses the roles' models, in a browser too; `test/page.test.ts` presses Merge, looks at
the card's height while its words are gone, reads Main's chat and finds the memory's row in a browser; `test/memory.test.ts` has this plugin beside `../memory` and without
it, and hands over the notes from before; `test/open-changes.test.ts` looks at the asked commit in the Changes pane, with
real git and in a browser; `test/rail.test.ts` looks at the sidebar with this plugin alone and beside projects,
panes-as-tabs and rail-keys (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh`). `TEAM_WORKTREES`
puts the worktrees elsewhere, `TEAM_PICTURES` names a folder for pictures of those in a browser.
