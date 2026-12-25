# Tasks

A project's tasks as things of their own (`vantuh.tasks.task`): each one is linked, mentioned, moved and deleted like any
other thing (Pi Roam archives workspaces, not things), and its agents see the open ones.

## What a task is

- **Title**: the thing's name (Rename in the rail's menu).
- **Status**: To do, Research, In progress, Done (`todo`, `research`, `doing`, `done`). Research means look into it and
  report, change nothing.
- **Priority**: Highest, High, Medium, Low, Lowest.
- **Description**: one Markdown text people and agents edit at once, as a document's.

Made with **+ New** in a place (Editor there; in a project it is under Recommended here) or by an agent. A task in a
project shows at the project's top in the coding rail (a kind with a view of its own is content), and opens in the main
area: its Status and Priority rows over the description.

## Done tasks out of the way

A project's done tasks live in its subproject **Done**, folded in the rail until opened. Whoever sets a task's status
(a person, or a session's agents with `update`) moves it with that change: to **Done**, into its project's Done (made
there on the first one, working in the project's folder, by whoever set the status); from Done to another status, back
up to the project. The plugin's server moves it as the server (`done-place.ts`), after the status call answered: only
tasks, only between a project and its own Done, as Pi archives a session for its agents (their right checked in the
session, the archive done as the server). A task outside a project stays where it is; so does one whose project's
sessions work in no folder (no Done can be made there). A failed move is reported and leaves the status changed. A
task's view open where it lived follows it. Tasks in Done reach no session's open tasks section (no session is below
it), which is what done means.

## For agents

- **Prompt section** `tasks`: the open tasks (not Done) the session's agents hold, highest priority first, one line
  each with its id, status and priority. A project's tasks reach every session in it; a session's own too. No section
  while none is open.
- **Tools** (`vantuh__tasks__task`, behind code mode): `make({ workspace?, name, status?, priority?, description? })`,
  `read({ task })`, `update({ task, status?, priority? })`, `edit({ task, edits })`, `write({ task, markdown })`.
  Rename, move and remove are the things tools'.
- **Where make puts a task**: the nearest project above the session, else the session; or `workspace`, a place on the
  session's path (the session included). A session's agents have no role in their project, so the worker asks the
  plugin's server (`TaskMaking`, `making.ts`), which finds the place on the session's own path (`Locate`, as the
  worker) and makes the task as trusted code, by the session's agents. Only tasks, only on that path.
- **Mentions**: `@` a task in the composer and the agent gets its status, priority and description.

## Who may

Read (Viewer) sees a task; Write (Participant) changes its status, priority and description: a session's agents reach
a project's tasks at Participant through their session. A person makes one as Editor where it is made; agents through
make, above.

## Limits

- The rail sorts a level's things by name and has no fold of their own: tasks sit at the project's top with the
  documents, hidden only by the rail's Things switch.
- The rail's row shows no status or priority (it would need a hold per row).
- Stored in Pi (the backup's), not in git.
