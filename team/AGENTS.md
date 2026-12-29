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
| `rail.tsx`, `others.ts` | "Other sessions" in the sidebar |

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
- **Prompts are constant texts** by role and task: a section that changes has the provider read the whole chat anew. What
  changes comes as a note.
- **An entry kind of the plugin needs a renderer** (`entryRenderer` in `web.tsx`), also one people shouldn't see: without it the
  chat draws an empty message by "Someone".
- **Nothing is deleted that isn't on the target.** A worktree stays with uncommitted changes, off its branch, or when git can't
  read it; a branch stays when it is ahead, after a landing when its tip isn't the submitted commit. In doubt, keep.
- **A task keeps the folder it started in.** The project's settings may name another repository by now.
- **An error in the lander goes to the coordinator** as a refusal. Retried by itself it would hold up every other task.
- **"Other sessions" is no workspace.** `rail.tsx` gives the coding rail a model whose level has one more place, inert so
  the rail reads nothing of it; the rows below are the rail's own objects. What the group holds is found by the identity of
  its row's `path`, which the rail hands on to its level. Whose session it is comes from the team's `main` and `tasks`; a
  team that can't be read leaves the list as Pi Roam's.
- **The amber number on a session's row** is `../projects/asking.tsx`, by the rail model's `look`; `rail.tsx` draws only the
  group's own.
- **Never replace a rail token directly:** `../projects/wrap.tsx` draws every plugin of ours around it, in plugin order.
- Texts from Ultimate keep its words where the plugin works the same, so that a newer version can be compared.

## Tests

`test/landing.test.ts` and `test/safety.test.ts` run the server with real git; `test/agents.test.ts` has scripted models go the whole way through the
real tools and prompts; `test/page.test.ts` presses Merge and reads Main's chat in a browser, `test/rail.test.ts` looks at the sidebar with this plugin alone and
beside projects and attention (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium>`).
`TEAM_WORKTREES` puts the worktrees elsewhere, `TEAM_PICTURES` names a folder for pictures of both.
