# How the code of Team works

A way through this plugin's code for somebody who has never read it: who is who, the way of one task from start to landing,
what each folder answers for, and where to look when something is wrong. A small list of the plugin's words is at the end.

Pi Roam is the app in which people work with their agents; a plugin like this one adds to it. What it does for people is
in the [README](../README.md), the rules for changing it in [AGENTS.md](../AGENTS.md).

## What is what

- **Main** is a project's one lasting session (a chat with an agent). It plans and hands out work, and edits no files.
- A **coordinator** is an agent that does one task, in a session and a git worktree (a second checkout) of its own.
- A **helper** is a subagent in a role: a further conversation inside one of these sessions, with one small job such as
  review, test, or look something up.
- The **lander** is plain code, no agent. It merges finished work, runs the checks, and moves the target branch once a
  person said yes.

The plugin runs in three programs. For each, Pi Roam loads one file by its name, so these three stay in the top folder:

| File | Where it runs | What it does |
| --- | --- | --- |
| `server.ts` | on the server, once | Keeps the data, checks who may do what, moves tasks on |
| `worker.ts` | in each session's own process | Gives the agents there their instructions and tools |
| `web.tsx` | in the browser, once per tab | Draws the Team page, the questions and the sidebar |

Worker and page never touch the data themselves. `TeamKind` in `contract.ts` lists what they can read and call, and each
call arrives in `server.ts`. One of the things to read there is `mine`: it tells a session whether it is Main, a coordinator
or neither, and `worker.ts` gives its agents their tools by that.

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
  checking --> working: conflict, failed check or error
  checking --> asking: checks passed
  asking --> queued: submitted anew
  asking --> working: the person says Not yet
  asking --> approved: the person says Merge
  approved --> landed: on the target
  approved --> working: could not land
```

1. **`starting`.** Main's tool `start` calls `createTask` in `tasks/start.ts`, which only writes the row. A moment later
   `startTask` there makes the worktree and the session, and sends it the brief.
2. **`working`.** The coordinator edits and commits. `recordReview` stores what its reviewer found, and `submit` hands the
   work in (both `tasks/review-and-submit.ts`). It refuses while something isn't committed, and `reviewGate` refuses code
   that nobody has reviewed as it is now, or in which the last review found something that blocks (P0 or P1, the two gravest
   of four levels). A change of texts and pictures alone needs no review.
3. **`queued`, then `checking`.** `landTasks` in `tasks/land.ts` takes one task at a time per repository. `mergeAndCheck` in
   `landing/lander.ts` makes it one commit on top of the target, in a worktree of the lander's own, and runs the project's
   checks there. When something fails, `sendBack` gives it back to the coordinator with the reason.
4. **`asking`.** `askToLand` in `tasks/ask-to-land.ts` puts the question to people and reads the answer. `LandForm` in
   `page/questions.tsx` draws it, and `page/open-changes.tsx` in it the way to the code. If the coordinator submits again
   meanwhile, the question is withdrawn and the new work starts at step 3.
5. **`approved`.** `moveTarget` in `landing/lander.ts` moves the target branch to the commit. If something else landed there
   meanwhile, the checks run again first, without a second question.
6. **`landed`.** Main is told. `cleanUp` in `tasks/clean-up.ts` removes the worktree and the task's branch, unless work
   would be lost; two days later `archiveSession` there puts the session away.

Until a person has said yes, a task can also end without a landing: it is **`closed`** then, a state the picture leaves out.
`closeTask` in `tasks/close.ts` does that when an agent or a person asks for it, or when the task's session was archived.
When its session is deleted, `sessionGone` in `store/store.ts` does it. `landed`, `closed` and `failed` are final.

## The folders

The top folder also holds what several parts share: `contract.ts` (the data's shapes, and what can be called),
`questions.ts` (what is asked of a person before a landing and before a merge request, and what they can answer),
`messages.ts` (the words people see), `beside-chat.ts` (opens a tab beside a session's chat) and `plugin.ts` (makes the
plugin's names).

### `store/`: what is remembered

The tables. Each write happens whole or not at all. It must not ask who calls, nor touch git or a session.

- `tables.ts`: what is kept, column by column: teams, tasks, reviews, merge requests, messages to sessions that are
  not delivered yet (`Reports`), and the notes from before the memory was a plugin of its own.
- `store.ts`: every query and every write.

### `tasks/`: a task's life

Decides what happens next to a task. It must not keep a task's progress anywhere but in the store.

Start reading at `lookForWork` in `engine.ts`: it says for each state what is done. What takes long is split in two: an
agent's tool only writes down what is wanted, and the engine does it a moment later. So `start.ts`, `wait.ts` and
`propose-merge-request.ts` hold two functions for one step, and what `submit` takes in is done by `land.ts`.

| File | What it does | Called by an agent's tool | Run by the engine |
| --- | --- | --- | --- |
| `engine.ts` | Looks each second at what is to do and has it done. Delivers what sessions are to be told | | |
| `start.ts` | Starts a task | `start` → `createTask` | `startTask` |
| `wait.ts` | Has a task wait until another is over | `wait` → `waitFor` | `endWaits` |
| `watch-stops.ts` | Notices a coordinator that stopped, and tells Main; not one that waits for a person who wrote to it | | `watchStops` |
| `review-and-submit.ts` | Records a review, and takes finished work in | `verdict` → `recordReview`, `submit` | |
| `land.ts` | Takes tasks through the lander, one by one | | `landTasks` |
| `ask-to-land.ts` | Asks a person whether to merge | | `askToLand` |
| `asked-change.ts` | Has Pi Roam's Changes pane show the commit a person is asked about. Pi Roam calls it | | |
| `clean-up.ts` | Removes a finished task's worktree and branch, and archives its session | | `cleanUp`, `archiveSession` |
| `close.ts` | Ends a task that won't land | `conclude` | |
| `propose-merge-request.ts` | Asks a person about a feature's merge request, and has it made | `propose_mr` → `proposeMergeRequest` | `followMergeRequest` |
| `give-memory.ts` | Has the project get its memory, with the notes the team kept before that was a plugin of its own | | `giveMemory` |
| `follow-card.ts` | Moves the kanban card a task is for: to `doing` at its start, to `review` once all tasks for the card are over and one landed | | `followCard` |
| `overview.ts` | Tells Main how things stand; its note reads that, no tool | `projectOverview` | |
| `settings.ts` | Changes how work lands, if the repository can follow, and the models | `configure` → `changeSettings` | |
| `caller.ts` | Says who calls, and whether they may | | |
| `job.ts` | What the engine's jobs share | | |

### `landing/`: git and the project's commands

Works on the repository and answers what came of it. It must not change a task's state: that is up to `tasks/`.

- `lander.ts`: one task as one commit, the checks on it, the files it changes, moving the target.
- `git.ts`: the single git steps: worktrees, branches, what changed.
- `run.ts`: runs git, and the project's commands with time limits; one fails also by a part before a pipe.
- `merge-request.ts`: pushes a feature branch and opens its merge request.
- `places.ts`: where worktrees are kept, and how branches are named.

### `sessions/`: reaching a session from the server

The means only. It must not decide when a coordinator is told something: that is up to `tasks/`.

- `sessions.ts`: how a session stands, and whether a person wrote to it last; telling it something, asking its people and
  reading their answer, stopping and archiving it.
- `main-session.ts`: makes Main's session, once.
- `coordinator-session.ts`: makes a coordinator's session, in its task's worktree.
- `cards.ts`: the project's kanban board: gives Main a card, finds the card a task is for, and says what Main and a
  coordinator are told of it.

### `agents/`: what agents read, and their tools

For `worker.ts` alone, which decides who gets what. No rule must rest on these texts: a model can overlook them. What
enforces a rule is code, on the server or in the worker (`REFUSED_TOOLS` in `prompts.ts` lists the tools the worker refuses
in Main's session).

- `prompts.ts`: the instructions for Main and for a coordinator.
- `roles.ts`: the helpers: instructions, tools, the shape of their answer.
- `overview-note.ts`: tells Main how the project stands, when that is new.
- `main-tools.ts`, `coordinator-tools.ts`, `shared-tools.ts`: the tools of the one, of the other, and of both. Most only
  pass the call on to the server; `role` puts a helper's task together itself.
- `compact.ts`: Main's tool to shorten its own conversation.

### `page/` and `sidebar/`: what people see

They draw what the server says and call its methods. They must not guard anything: a hidden button protects nothing.

- `page/screen.tsx`: the Team page, made of three parts: `page/tasks.tsx`,
  `page/landing-settings.tsx` (how work lands) and `page/models.tsx` (the model of each role). `page/part.tsx`: the frame around each.
- `page/questions.tsx`: how a person sees the two questions. `page/open-changes.tsx`: the link from there to the code.
  `page/steady-card.tsx`: keeps the card around them, which is Pi Roam's, from shrinking while it is read again.
  `page/team.module.css`: the styles of the page and the questions.
- `sidebar/tree.ts`: which session stands in which group. `sidebar/rail.tsx`: makes the tree of it, and draws the groups.
- `sidebar/members.tsx`: the rows of Main, coordinators and subagents. `sidebar/rail.module.css`: the sidebar's styles.
- `sidebar/teams.ts`: reads every team the person may see, for `rail.tsx`, `mains.tsx` and `silent.tsx`.
- `sidebar/mains.tsx`: draws nothing; tells the projects dashboard and the kanban board who this project's Main is.
- `sidebar/silent.tsx`: draws nothing; tells the projects plugin which tasks are over, so that they light up no project.
- `sidebar/cards.tsx`: draws nothing; tells the kanban board how the tasks for each of its cards stand.

`rail.tsx` is the hardest file here, as it works in a roundabout way: it changes what Pi Roam's sidebar (the *rail*) is
told to draw. The rail asks a *model* (its data, no AI) what is on each level of its tree. The one made here answers with
extra rows, such as a group, and with what is below them. The rail believes them to be further places, and this file
remembers what each really is.

### Who uses whom

```
server.ts ─→ tasks/ ─→ landing/
                    ─→ sessions/
worker.ts ─→ agents/
web.tsx   ─→ page/
          ─→ sidebar/
```

All use the shared files at the top, and no arrow goes back. `server.ts` also uses `sessions/` itself. `store/` serves
`server.ts`, `tasks/` and `sessions/` (`landing/` takes only its types). The sidebar, `page/`, `beside-chat.ts`,
`sessions/cards.ts`, `tasks/follow-card.ts`, `server.ts` and `web.tsx` use files of three other plugins: `projects` (the
projects dashboard), `kanban` (the board) and `panes-as-tabs` (a session's parts as tabs). A fourth is `memory`, which
keeps what the project's agents have to remember: `server.ts` tells it that Main writes, `tasks/give-memory.ts` has it made,
`agents/` names its tools and puts its own note before a message by the same code, and `page/` has its page's outline.

## The few ideas to know

- **The state in the store is the only truth.** A crash or a restart can cut a job off anywhere. So a task's job reads its
  row, does a step that can be done twice, and writes the next state only if the row is still as expected (`patch` in
  `store/store.ts`). What a session has to hear is stored in that same write and sent from there.
- **A look each second.** `lookForWork` in `tasks/engine.ts` reads the tasks and starts a job for what is to be done,
  never two for the same thing. One that breaks off with an error is tried again after 15 seconds, but for two: a task
  that can't be started is `failed`, and one that can't be landed goes back to its coordinator. So a fault in one
  team holds up no other.
- **The server decides who may do what.** `requireMain` and `requireOwnTask` in `tasks/caller.ts` go by the session that
  calls, never by what it says it is. Only what the server can't see is refused in the worker: Main and its helpers can't
  use `write` and `edit`, a coordinator can't record a review itself, and only Main can shorten its conversation.
- **Instructions stay the same, news comes as a note.** A model that finds the beginning of a conversation unchanged
  doesn't have to read it again, which saves time and money. New instructions would undo that. So how things
  stand goes in front of Main's next message instead (`agents/overview-note.ts`), as what changed in the memory does.

## Where to look when…

| … | Look at |
| --- | --- |
| a task is stuck | Its state on the Team page, then that step above. `watchStops` in `tasks/watch-stops.ts` notices a coordinator that stopped; with one that talks with a person nothing happens until they write. A failed job is in the server's log (`pi-roam paths` says where) as `team: …; tried again` |
| a card on the board doesn't move | `followCard` in `tasks/follow-card.ts`: it leaves a card alone that somebody moved since, and goes to `review` only from `doing` |
| a check fails | `mergeAndCheck` in `landing/lander.ts` runs it, `runCommand` in `landing/run.ts` has the time limits. The commands are set on the Team page |
| work can't be handed in | `submit` and `reviewGate` in `tasks/review-and-submit.ts`: each refusal says why |
| a coordinator should be told something else | `COORDINATOR_PROMPT`, `REVIEW_RULE` and `coordinatorText` in `agents/prompts.ts`. What it hears on the way is in `tasks/`, a tool's description in the `…-tools.ts` files of `agents/` |
| the sidebar shows something wrong | A session in the wrong group: `sidebar/tree.ts`. A group: `sidebar/rail.tsx`. An icon, a mark or a subagent: `sidebar/members.tsx` |
| the Changes pane shows the wrong code for a question | `serveAskedChange` in `tasks/asked-change.ts` |
| the question should show something else | Its fields in `questions.ts`, filled in by `askToLand` in `tasks/ask-to-land.ts`, drawn in `page/questions.tsx` |
| an agent runs on another model than expected | `models` in the settings, on the Team page. `role` in `agents/shared-tools.ts` hands it to a helper, `sessions/` to a new coordinator or Main; it never changes one that is there |
| a word on the page should change | `messages.ts`; the line that asks a question is in `questions.ts` |

## The words

The plugin's own:

- **task**: one piece of work with one coordinator, and its row in the store.
- **target**: the branch a task lands on.
- **landing**: moving the target to the commit that was checked.
- **overview**: how the project stands, in words, for Main. Called `now` where agents and the contract see it.
- **look**: what the engine does each second: read what is stored and see what is to be done.
- **job**: one thing the engine does, such as starting a task. It runs beside the others and under a name of its own.
- **report**: a message from the plugin to a session. It is stored first and then sent, and it wakes the agent.
- **note**: how things stand, in front of Main's next message (`agents/overview-note.ts`). An entry of the project's memory
  is a note as well, but not this plugin's. The `note` a coordinator submits is
  another thing: words for Main alone. So is that of an answer: what the person wrote along with it.
- **review**: what a reviewer found in the code at one commit. The tool that records it is called `verdict`.
- **review gate**: the rule that no code lands without a good review of it (`reviewGate`).
- **fingerprint**: stands for the code a branch changes. While it is the same, the review still counts.
- **question**: what a person is asked before a landing or a merge request. Pi Roam calls it a request.
- **to close, to conclude**: to end a task without a landing. People close it, agents conclude it; it is `closed` either
  way.
- **helper, subagent**: a subagent is any further conversation in a session; a helper is one in a role of the team. The
  sidebar shows both alike and says subagent.
- **`Main` and `main`**: Main is the agent. Small, `main` is a branch, the mode in which all tasks land on one branch, or
  in Pi Roam's own words a session's first conversation (`scope: "main"`).

Pi Roam's:

- **thing, workspace**: nearly everything is a thing in a workspace. A team is a thing in a project; projects and sessions
  are workspaces.
- **kind**: what sort of thing something is, with all that can be read of it and called.
- **to hold**: to keep a live link to a thing. What is held is always current.
- **`ctx`, `root`**: who acts, and until when. `root` is the server itself, which may do everything.
- **`tx`**: one write to the store, made whole or not at all.
- **code mode**: an agent writes a small script that calls tools, instead of calling them one by one.