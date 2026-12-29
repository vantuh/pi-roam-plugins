# Building team

What it does for people is in `README.md`.

## The parts

| File | What it holds |
| --- | --- |
| `contract.ts` | The kind `vantuh.team.team` (`override`: one per project), settings, tasks, memory |
| `store.ts` | The tables and every write, each one transaction; `patch` changes a task only from the states it names |
| `engine.ts` | What moves tasks on: a look each second, one job per thing to do |
| `lander.ts`, `git.ts`, `run.ts` | A task as one commit on its target, the checks, moving the target |
| `calls.ts`, `close.ts` | What agents ask; who asks is the session of the link, never an argument. `reviewGate` decides what may land |
| `sessions.ts` | Telling, asking, stopping and archiving sessions |
| `worker.ts`, `prompts.ts`, `roles.ts` | What a session's agents get, by `mine`: Main, a coordinator, or nothing |
| `note.ts`, `compact.ts` | `<now>` and changes of the memory before a run's first input; Main's own compaction |
| `screen.tsx`, `questions.tsx` | The Team page and the two questions |
| `rail.tsx`, `tree.ts` | The tree in the sidebar: which row stands where, the groups that fold |
| `mains.tsx` | Names each Main for the projects dashboard, by `../projects/mains.ts`, and for the board's button, by `../kanban/takers.web.ts` |
| `cards.ts` | Takes the cards of the project's own board for Main (`../kanban/takers.ts`), and what Main is told of one |
| `members.tsx` | Its rows: Main's and the coordinators' icon, arrow and marks; the subagents and how one opens |

## Rules

- **A task's state is the only truth.** A job reads its row, does a step that can be repeated, and writes the next state with
  the one it expects. A crash or a reload runs the step again; never keep progress in memory. `resting` is the exception: it
  only delays telling Main of a stop.
- **What a session is told** goes into `reports` with the state change, in one transaction, and is sent from there under a
  stable id, so nothing is lost or said twice.
- **The review is tied to the code, not the commit:** `codeOf` is git's patch id of what the branch changes outside texts and
  pictures. Merging the target in keeps it, unless lines close to the change are others then. The server knows only the session, so the worker refuses the
  `verdict` tool in the coordinator's own conversation.
- **A question is raised as the session's worker** (`ask`), since only that gives a card in the chat and can be withdrawn. Its
  key makes a repeated raise the same request.
- **The question's look:** the form in `questions.tsx` has to do without `../theme`, which frames the card and styles the
  buttons by `data-team-question`, `data-team-keys` and `data-team-given`. The answer's line reads the request once more
  (`useRequest`) for who and when, and then hides Pi Roam's own "Answered by …" (`data-request-settled`, right before the
  form); if Pi Roam changes that, the name stands there twice.
- **The memory's list carries lines, never texts:** every agent and page holds it. The page reads a text when it is unfolded
  or copied, and again when its line's `updated` changes.
- **A card is given as the person who presses:** `use.open` and their Send in Main's session decide, else the board makes
  a session as without a team. The button knows of `use` alone, so somebody kept out of Main's session reads "Give to
  Main" all the same: the page can't tell that from an archived Main. What Main has to know of cards stands in the message, not in its prompt. Moving the card is
  Main's; neither the lander nor a coordinator's state does it.
- **Prompts are constant texts** by role and task: a section that changes has the provider read the whole chat anew. What
  changes comes as a note.
- **An entry kind of the plugin needs a renderer** (`entryRenderer` in `web.tsx`), also one people shouldn't see: without it the
  chat draws an empty message by "Someone".
- **Nothing is deleted that isn't on the target.** A worktree stays with uncommitted changes, off its branch, or when git can't
  read it; a branch stays when it is ahead, after a landing when its tip isn't the submitted commit. In doubt, keep.
- **A task keeps the folder it started in.** The project's settings may name another repository by now.
- **An error in the lander goes to the coordinator** as a refusal. Retried by itself it would hold up every other task.
- **The tree's groups are no workspaces.** `rail.tsx` gives the coding rail a model whose levels have more rows, inert so
  the rail reads nothing of them and always asks for the level below: what stands under Main, a session's subagents, the
  two groups. What a row stands for is found by the identity of its `path`, which the rail hands on. A session's row is a
  copy of the rail's own object, kept while that one is, so Pinned draws the same session as ever. Whose session it is
  comes from the team's `main` and `tasks`; a team that can't be read leaves the list as Pi Roam's.
- **A row that can't be drawn must not hide those below it:** then `Broken` gives the whole rail Pi Roam's own model back.
- **What is held for the sidebar:** each team's `main` and `tasks` (`useTeams`; `mains.tsx` shares that hold and keeps it
  for the page's life); the Inbox once; and the `subagents` list of Main, of every coordinator at work and of every
  finished one that isn't archived, folded or not, as a fold says that one inside failed. Never those of "Other sessions":
  their own status says enough. The server reads these lists, no session wakes.
- **The amber number on a session's row** is `../projects/asking.tsx`, by the rail model's `look`, and counts its subagents'
  questions too. `rail.tsx` and `members.tsx` draw only a folded group's and a subagent's.
- **A row's end** is laid out by `../projects/row-end.module.css`, never by a rule of its own, or it leaves the column of
  Pi Roam's rows.
- **A subagent opens by its address** (`~side/pi.subagents.pane/<conversation>`), and just before by a write to the
  session's stored area (`../panes-as-tabs/area.ts`) that puts its tab into the chat's group. Without that write Pi Roam
  makes a split, which is what a new name of the slot would leave; a new version must be followed there.
- `data-vantuh-helper` (`<session>:<conversation>`) is read by `../rail-keys`.
- **Never replace a rail token directly:** `../projects/wrap.tsx` draws every plugin of ours around it, in plugin order.
- Texts from Ultimate keep its words where the plugin works the same, so that a newer version can be compared.

## Tests

`test/landing.test.ts` and `test/safety.test.ts` run the server with real git; `test/agents.test.ts` has scripted models go
the whole way through the real tools and prompts; `test/cards.test.ts` has this plugin beside `../kanban`, in a browser too;
`test/page.test.ts` presses Merge, reads Main's chat and the memory in a browser, `test/rail.test.ts` looks at the sidebar
with this plugin alone and beside projects, panes-as-tabs and rail-keys (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium>`).
`TEAM_WORKTREES` puts the worktrees elsewhere, `TEAM_PICTURES` names a folder for pictures of both.
