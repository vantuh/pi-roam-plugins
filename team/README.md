# One session per project

You talk to one lasting session, **Main**. It keeps the whole picture, remembers what you decide and hands the work to
others; you look in on them when you like. **Off until you turn it on**, on the Plugins page, and then only in projects you
give a team.

- **Main** answers, plans and hands out work. It changes no files itself.
- **A coordinator** does one task from start to finish: a session of its own, in a git worktree of its own. Open it, read
  along, write to it. Several work at once. If one stops, Main is told and sees to it. One that answered you in its own
  chat hasn't stopped: it waits for you, and Main leaves it alone, unless its run failed or its work didn't land.
- **Helpers** are its subagents: reviewer, tester, scout, worker, designer.
- **The lander** is code, no agent. It merges a finished task with its target, runs your checks on the result and asks you.
  Nothing lands without your yes.

## Start

1. **+ New → Team** in a project whose folder is a git repository. Main appears in the sidebar.
2. Open **Team** and set how work lands: the checks that must pass, and the commands that set up a new worktree
   (`$TEAM_REPO` is your repository's folder, so `cp -cR "$TEAM_REPO/node_modules" .` copies packages at once on a Mac). Or
   ask Main to work both out.
3. Tell Main what you want done. "Remember: …" keeps a rule for good.

With a [board](../kanban/) in the same project, **Give to Main** in a task does the same: Main reads the card and hands it
on. The card then shows how far it is: at work, waits for you, stopped, landed. It goes to Review by itself once all work for
it is over and one part has landed; where a report or an answer is the result, Main moves it. Done is yours. For a change
that shows, the coordinator puts a picture on the card. Several cards can be with Main at once; while it works, the next one
waits its turn.

## In the sidebar

A project with a team shows Main, right below it the coordinators at work, then two groups that fold. A session's
subagents stand one step in, along a thin line.

```
◆ Main
│  • scout                 Main's own subagent
⑂ Fix the sign-in          a coordinator at work
│  • reviewer              its subagents
│  • builder
✓ Finished 2             ›
▭ Other sessions         ›
```

- **A press on Main or a coordinator** opens its chat and unfolds its subagents. **The arrow** beside its icon only folds
  and unfolds them; without subagents there is none.
- **A press on a subagent** opens its chat as a tab beside its session's, at the whole width, where you can write to it.
  Back returns. An archived one is gone from the tree.
- **Finished** holds the tasks that are over for as long as their sessions are there. One that didn't land says `closed` or
  `failed` after its name.
- **A task that is over is silent:** no mark for it or its subagents, here, on its project's row or on the dashboard, only
  the amber number if one of them asks you something. What came of it Main tells you, so follow Main's square. It stays
  silent if you write to that session again: you are in its chat then.
- **Other sessions** are all the rest of the project's.
- **A session that waits for you** ends in an amber number, in place of its own mark; its subagents' questions count too. A
  failed one keeps the red mark beside it.
- **A fold hides nothing that wants you.** At its end you see an amber number for questions, and that something in it
  failed; else, at Other sessions, that one in it is unread or works. There only the sessions count, not their
  subagents' failures. Finished shows the number alone. The session or subagent you are in always shows.
- **On the [projects](../projects/) dashboard** a press on the project's name opens Main.
- **It is only a view.** Nothing moves: links, rights, menus, pins and the order are Pi's own. What you fold stays so on
  this device.

## How work lands

| | One branch | Feature branches |
| --- | --- | --- |
| Tasks land on | `main`, or the branch you name | a branch per feature, such as `feature/T-12-login` |
| Who makes it | it is there | the plugin, from the newest base branch (`develop`) of the remote |
| Several tasks | all on that branch | tasks of one feature share its branch |
| Pushed | never | after a second yes, with its merge request |

- **Each task becomes one commit** on its target, with the message its coordinator wrote. `git revert` takes it back.
- **Code needs a review.** Without a reviewer's verdict on the code as it is, or with something open that blocks, a task
  can't be handed in. A change of Markdown or pictures alone needs none. The reviewer also names code that
  needn't be there, which alone never blocks. After three reviews in a row that found something blocking, the coordinator
  stops and asks you.
- **Checks come before the question,** so you are asked only about what passed. The question folds up what changed and the
  commands that passed; once answered, it says who said what and when. **Not yet** sends your words back to the coordinator.
- **Open changes** in the question shows the code in Pi's Changes pane, from the Inbox too: the one commit that would land,
  against its target, without what others landed or what isn't pushed yet. Comment on its lines and **Send** if you like:
  they reach the coordinator and answer nothing. It can hand in a new version, which replaces the question; until then
  **Merge** lands what you were shown, and **Not yet** stops it. Once answered, the link is gone.
- **What landed meanwhile** is merged in and checked again after your yes, without asking twice.
- **Merge requests** are opened by `gh` (GitHub) or `glab` (anything else), signed in as you. Without them the branch is
  pushed and you open it on the site. Only the commits you were shown are pushed.

Checks run with the environment Pi was started with: a tool of another version than your terminal's may answer. Put the
right one first in the command, such as `PATH="$HOME/.nvm/current/bin:$PATH" npm test`. The lander has one worktree for
all tasks and sets it up once, so where tasks change dependencies, let the first check install them.

A command that ends in a pipe, such as `npm test | tail`, fails if a part before the pipe fails. This holds for the last pipe
alone: in `npm test | tail && npm run lint` failing tests still pass, so give each its own line. For a part that may fail
write `{ npm audit || true; } | tail`. A part that `head` cuts off, as in `yes | head -1`, doesn't count as failed, but some
programs, such as `curl`, report that as an error of their own and need the same form.

## Memory

What you tell Main to remember stands in the project's [memory](../memory/), a plugin of its own: a project with a team has
one by itself, with a row in the sidebar. Only Main writes there; every coordinator and every other session of the project
starts with the list. With that plugin off the team works on, without notes.

## Models

Each part of the team can run on a model of its own, so a cheaper one can do what doesn't need the best. On the Team page,
**Models** has a row for Main, coordinators and each helper: choose a model and how much it thinks, or **No model** to take
the choice back. It is saved at once. Or tell Main: "reviewers on Opus, high".

| | Without a choice | When a choice counts |
| --- | --- | --- |
| Coordinators | the model in the project's Session defaults | for tasks started from then on |
| Helpers | the model of the agent that starts them: Main or a coordinator | for helpers started from then on |
| Main | the model in the project's Session defaults, when Main is made | only when Main is made anew. The one you have changes its model in its own chat, as any session does |

If a chosen model is no longer offered here, its row says so. Until you choose another or none, a task whose coordinator
should run on it fails at its start with the reason, and such a helper isn't started; the agent that wanted it is told why.

## Turning it off

- **Nothing is lost.** Main and the coordinators become ordinary sessions, and the sidebar is Pi's own list again. Tasks
  and settings stay and go on once it is on again. The memory works on, and every session of the project can write there
  then. Worktrees stay in `~/.local/share/pi-team/`.
- **To clear up first,** press **Close** at each open task: its coordinator stops and its worktree goes. Commits that didn't
  land stay on their `team/…` branch, and a worktree with changes that aren't committed is kept.
- **Deleting the Team** deletes its tasks and settings; Main's session and the memory stay.

## Limits

- **An agreement, not a wall.** `write` and `edit` are refused to Main, but `bash` can do anything you can, past the lander
  too. Commands run as you, without a sandbox.
- **Your own uncommitted files:** if one is in the way of a landing, git refuses, your file stays, and the task goes back.
- A finished task's chat can be read for two days, then it is archived. Archiving a coordinator's session yourself ends its
  task; what it committed stays.
- **Open changes** needs Pi's Version control and Git plugins and the right to read the task's files, else it isn't there.
  Before and after the question the Changes pane is Pi's own again: it compares with `origin/main`, so what others haven't
  pushed shows too. For what has landed, the command below the files shows it.
- Hooks of the repository run for the coordinators' own commits, not for the lander's.
- Sessions on this device only. [finished](../finished/) and [push](../push/) tell you of each of the coordinators' runs.
- Somebody invited to the project alone, not to all of Pi, sees its sessions in one list, without groups or subagents.
- A pinned session stands in Pinned as Pi draws it, without its subagents, and silent if its task is over.
- Only the sidebar opens a subagent at the whole width. Opened from the chat, or by an address on a device that didn't have
  it open, it is where Pi puts it: in a split. If you split a session's area yourself, a subagent takes the chat's part.
- Pi doesn't say whether you have read a subagent's answer, so it is never marked unread.

The way of working, and most of the agents' words, are [Ultimate](https://github.com/HazAT/ultimate/tree/roam)'s, cut to one
plugin. New here: the review a landing depends on, one commit per task, the feature branches and the question before each
landing.

To read the code, start with [how it works](docs/how-it-works.md).
