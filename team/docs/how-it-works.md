# How the code of Team works

A way through this plugin's code for somebody who has never read it: who is who, the way of one task from start to landing,
what each folder answers for, and where to look when something is wrong.

What the plugin does for people is in the [README](../README.md), the rules for changing it in [AGENTS.md](../AGENTS.md).

## What is what

- **Main** is a project's one lasting session (a chat with an agent). It plans and hands out work, and edits no files.
- A **coordinator** is an agent that does one task, in a session and a git worktree (a second checkout) of its own.
- A **helper** is a subagent inside one of these sessions, with one small job: review, test, look something up.
- The **lander** is plain code, no agent. It merges finished work, runs the checks, and moves the target branch once a
  person said yes.

The plugin runs in three programs, so it has three ways in. Pi Roam finds them by name, so they stay in the top folder:

| Way in | Where it runs | What it does |
| --- | --- | --- |
| `server.ts` | on the server, once | Keeps the data, checks who may do what, moves tasks on |
| `worker.ts` | in each session's own process | Gives the agents there their instructions and tools |
| `web.tsx` | in the browser, once per tab | Draws the Team page, the questions and the sidebar |

Worker and page never touch the data. `TeamKind` in `contract.ts` lists what they can read and call; each call arrives in
`server.ts`. Its `mine` tells a session what it is, Main, a coordinator or neither, and `worker.ts` goes by that.

## The way of one task

A task is one row in the store, and its `state` says what comes next. It lands on its *target*: one branch for all tasks,
such as `main`, or a branch per feature, which is pushed later with a merge request. The project's settings say which.

```mermaid
stateDiagram-v2
  [*] --> starting: Main starts it
  starting --> working: worktree and session made
  starting --> failed: could not be made
  working --> queued: submitted
  queued --> checking: its turn
  queued --> working: an error
  checking --> working: conflict or failed check
  checking --> asking: checks passed
  asking --> working: Not yet
  asking --> approved: Merge
  approved --> landed: on the target
  approved --> working: could not land
```

1. **`starting`.** Main's tool calls `start` in `tasks/start.ts`, which only writes the row. A moment later `startTask`
   there makes the worktree and the session, and sends it the brief.
2. **`working`.** The coordinator edits and commits. `verdict` records what its reviewer found, and `submit` hands the work
   in (both `tasks/review-and-submit.ts`). It refuses while something isn't committed, the code isn't reviewed as it is now, or the
   last review found something serious (P0 or P1).
3. **`queued`, then `checking`.** `land` in `tasks/land.ts` takes one task at a time per repository. `check` in
   `landing/lander.ts` makes it one commit on top of the target, in a worktree of the lander's own, and runs the project's
   checks there. When something fails, `refuse` sends the reason to the coordinator.
4. **`asking`.** `askToLand` in `tasks/ask-to-land.ts` puts the question to people and reads the answer. `LandForm` in
   `page/questions.tsx` draws it.
5. **`approved`.** `move` in `landing/lander.ts` moves the target branch to the commit. If something else landed there
   meanwhile, the checks run again first, without a second question.
6. **`landed`.** Main is told. `cleanUp` in `tasks/clean-up.ts` removes the worktree and the task's branch, unless work
   would be lost; two days later `archive` there puts the session away.

Before `approved`, `close` in `tasks/close.ts` can end a task without a landing: it is **`closed`**. So it is when its
session is deleted (`sessionGone` in `store/store.ts`). `landed`, `closed` and `failed` are final.

## The folders

The top folder also holds what several parts share: `contract.ts` (the data's shapes, and what can be called), `requests.ts`
(what the two questions carry), `messages.ts` (the words people see), `memory-text.ts` (a memory as text, for agents and for
people) and `plugin.ts` (makes the plugin's names).

### `store/`: what is remembered

The tables. Each write happens whole or not at all. It must not ask who calls, nor touch git or a session.

- `tables.ts`: what is kept, column by column: teams, tasks, reviews, memories, merge requests, and messages not yet
  delivered (`Reports`).
- `store.ts`: every query and every write.
- `memory.ts`: the rules for a change of the project's memory.

### `tasks/`: a task's life

Decides what happens next to a task. It must not keep a task's progress anywhere but in the store.

Start reading at `look` in `engine.ts`: it says for each state what is done. The files named in both columns on the right hold
both halves of one step: the call writes down what an agent wants, and what `look` runs does it a moment later.

| File | What it does | An agent's call | Run by `look` |
| --- | --- | --- | --- |
| `engine.ts` | Looks each second at what is to do, and starts the job for it. Delivers what sessions are to be told | | |
| `start.ts` | Starts a task | `start` | `startTask` |
| `wait.ts` | Has a task wait until another is over | `waitFor` | `endWaits` |
| `watch-stops.ts` | Notices a coordinator that stopped, and tells Main | | `watchStops` |
| `review-and-submit.ts` | Records a review, and takes finished work in | `verdict`, `submit` | |
| `land.ts` | Takes tasks through the lander, one by one | | `land` |
| `ask-to-land.ts` | Asks a person whether to merge | | `askToLand` |
| `clean-up.ts` | Removes a finished task's worktree and branch, and archives its session | | `cleanUp`, `archive` |
| `close.ts` | Ends a task that won't land | `conclude` | |
| `propose-merge-request.ts` | Asks a person about a feature's merge request, and has it made | `proposeMr` | `followMr` |
| `overview.ts` | Tells Main how things stand | `now` | |
| `settings.ts` | Changes how work lands, if the repository can follow | `change` | |
| `caller.ts` | Says who calls, and whether they may | | |
| `job.ts` | What the jobs share | | |

### `landing/`: git and the project's commands

Works on the repository and answers what came of it. It must not change a task's state: that is up to `tasks/`.

- `lander.ts`: one task as one commit, the checks on it, the files it changes, moving the target.
- `git.ts`: the single git steps: worktrees, branches, what changed.
- `run.ts`: runs git, and the project's commands with time limits.
- `merge-request.ts`: pushes a feature branch and opens its merge request.
- `places.ts`: where worktrees are kept, and how branches are named.

### `sessions/`: reaching a session from the server

The means only. It must not decide when a coordinator is told something: that is up to `tasks/`.

- `sessions.ts`: how a session stands; telling it something, asking its people and reading their answer, stopping and
  archiving it.
- `main-session.ts`: makes Main's session, once.
- `coordinator-session.ts`: makes a coordinator's session, in its task's worktree.
- `cards.ts`: gives Main a card of the project's kanban board.

### `agents/`: what agents read, and their tools

For `worker.ts` alone, which decides who gets what. No rule must rest on these texts: a model can overlook them. What enforces a rule is code, on the
server or in the worker (`REFUSED` in `prompts.ts` is the list of tools the worker refuses in Main's session).

- `prompts.ts`: the instructions for Main and for a coordinator.
- `roles.ts`: the helpers: instructions, tools, the shape of their answer.
- `memory-section.ts`: the project's memory in the instructions.
- `note.ts`: tells an agent what changed since its last turn.
- `main-tools.ts`, `coordinator-tools.ts`, `shared-tools.ts`: the tools of the one, of the other, and of both. Most only
  pass the call on to the server (`wait` calls `waitFor` there); `role` puts a helper's task together itself.
- `compact.ts`: Main's tool to shorten its own conversation.

### `page/` and `sidebar/`: what people see

They draw what the server says and call its methods. They must not guard anything: a hidden button protects nothing.

- `page/screen.tsx`: the Team page, made of three parts: `page/tasks.tsx`, `page/memories.tsx` and
  `page/landing-settings.tsx` (how work lands). `page/part.tsx`: the frame around each.
- `page/questions.tsx`: the two questions. `page/team.module.css`: the styles of the page and the questions.
- `sidebar/tree.ts`: which session stands in which group. `sidebar/rail.tsx`: makes the tree of it, and draws the groups.
- `sidebar/members.tsx`: the rows of Main, coordinators and subagents. `sidebar/rail.module.css`: the sidebar's styles.
- `sidebar/teams.ts`: reads every team the person may see, for `rail.tsx` and `mains.tsx`.
- `sidebar/mains.tsx`: draws nothing; tells the projects dashboard and the kanban board who this project's Main is.

### Who uses whom

```
server.ts ─→ tasks/ ─→ landing/        worker.ts ─→ agents/       web.tsx ─→ page/
                    ─→ sessions/                                          ─→ sidebar/
```

All use the shared files at the top, and no arrow goes back. `server.ts` also uses `sessions/` itself. `store/` serves
everything on the left (`landing/` takes only its types). The sidebar, `sessions/cards.ts`, `server.ts` and `web.tsx` use
files of the plugins `projects`, `kanban` and `panes-as-tabs`.

## The few ideas to know

- **The state in the store is the only truth.** A crash or a restart can cut a job off anywhere. So it reads the row, does a
  step that can be done twice, and writes the next state only if the row is still as expected (`patch` in `store/store.ts`).
  What a session has to hear is stored with that write and sent from there, so nothing is lost or said twice.
- **A look each second.** `look` in `tasks/engine.ts` reads the tasks and starts a job for each thing to do, never two for the
  same thing. One that breaks off with an error is tried again after 15 seconds.
- **The server decides who may do what.** `asMain` and `ownTask` in `tasks/caller.ts` go by the session that calls, never by
  what it says it is. Only what the server can't see is refused in the worker: Main and its helpers can't use `write` and
  `edit`, a coordinator can't record a review itself, and only Main can shorten its conversation.
- **Instructions stay the same, news comes as a note.** Changed instructions would have the model read the whole
  conversation anew. So what changed in the memory, and for Main how things stand, goes before the next message
  (`agents/note.ts`).

## Where to look when…

| … | Look at |
| --- | --- |
| a task is stuck | Its state on the Team page, then that step above. `watchStops` in `tasks/watch-stops.ts` notices a coordinator that stopped. A failed job is in the server's log (`pi-roam paths` says where) as `team: …; tried again` |
| a check fails | `check` in `landing/lander.ts` runs it, `runCommand` in `landing/run.ts` has the time limits. The commands are set on the Team page |
| work can't be handed in | `submit` and `reviewGate` in `tasks/review-and-submit.ts`: each refusal says why |
| a coordinator should be told something else | `COORDINATOR`, `REVIEWS` and `coordinatorText` in `agents/prompts.ts`. What it hears on the way is in `tasks/`, a tool's description in the `…-tools.ts` files of `agents/` |
| the sidebar shows something wrong | A session in the wrong group: `sidebar/tree.ts`. A group: `sidebar/rail.tsx`. An icon, a mark or a subagent: `sidebar/members.tsx` |
| the question should show something else | Its fields in `requests.ts`, filled in by `askToLand` in `tasks/ask-to-land.ts`, drawn in `page/questions.tsx` |
| a word on the page should change | `messages.ts`; the line that asks a question is in `requests.ts` |
