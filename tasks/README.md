# Tasks

A project's tasks as things of their own (`vantuh.tasks.task`): each one is linked, mentioned, moved and archived like any
other thing, and its agents see the open ones.

## What a task is

- **Title**: the thing's name (Rename in the rail's menu).
- **Status**: To do, Research, In progress, Done (`todo`, `research`, `doing`, `done`). Research means look into it and
  report, change nothing.
- **Priority**: Highest, High, Medium, Low, Lowest.
- **Description**: one Markdown text people and agents edit at once, as a document's.

Made with **+ New** in a place (Editor there; in a project it is under Recommended here) or by an agent. A task in a
project shows at the project's top in the coding rail (a kind with a view of its own is content), and opens in the main
area: its Status and Priority rows over the description.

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
