# Kanban

A board per project (`vantuh.kanban.board`): its tasks in four columns, To do, In progress, Review and Done, made and
moved by people and by the project's agents.

## What a board is

- **One per place**, made with **+ New** where it is wanted (in a project it is under Recommended). An `override`
  kind: a second one in the same place is refused, and a place below (a session, a subproject) sees the nearest one
  above it.
- **Tasks live in the board**, not as things of their own: the rail shows the board alone, and Done is a column, not a
  place. A task is a title, a column (`todo`, `doing`, `review`, `done`), a Markdown description, and the session
  working on it.
- **Take into work** (a picked task's details, under Status) starts a session where the board lives, made as the person
  who pressed it and named as the task; moves the task to In progress, linked to it; and sends the session its first
  message in their name: the board and task ids, read it, work, move it to `review`. The card then says "In a session"
  and the button is **Open session**. A task has one session: pressing twice makes no second one.
- **The view**: New task above the columns; each column a list of cards, oldest first, with its count; a card dragged
  to another column moves the task; a picked card opens its details beside the columns: its title (saved on Enter or
  leaving the field), Status, the description (saved with Save), Delete (asked first).
- **Dictation**: where the `dictation` plugin is on, its mic stands under a task's description, for a new task and a
  picked one. The words go in at the caret (at the end of a field nobody clicked), saved as typed ones are.
  Without that plugin, or for anyone but an owner, there is no mic.
- **Descriptions are versioned**: a save names the version it started from and is refused when the description
  changed meanwhile (an agent edited it), the text kept in the field: Save again replaces it. Agents edit with exact
  replacements, which never need a version.
- **Looks**: Elanor's design tokens alone (backgrounds, borders, text, focus ring; a column's dot in the text and icon
  hues: information for In progress, warning for Review, positive for Done), so the theme in effect (Catppuccin here)
  restyles it as the rest of Pi.

## For agents

- **Only where a board reaches the session.** The kind's harness part withholds its tools (`kindTools: "withheld"`)
  and gives no section while the session's agents hold no board: a project without a board costs the agent nothing.
- **Prompt section** `kanban`: each board held (its name and id), its open tasks (not Done; at most 30, then a count),
  one line each with its id and column, and how many are done. A session started from a task is told so first.
- **Tools** (`vantuh__kanban__board`, behind code mode): `list({ board })`, `read({ board, task })` (title, column,
  description, version), `add({ board, title, column?, description? })`, `update({ board, task, title?, column? })`,
  `edit({ board, task, edits })`, `write({ board, task, markdown, version })`, `remove({ board, task })`.
- The instructions: move a task to `doing` when starting, to `review` when finished; a person moves it to `done`.

## Who may

Read (Viewer) sees the board's tasks; Write (Participant) adds, moves, describes and deletes them: a session's agents
reach their project's board at Participant through their session. Take into work is people's (Participant, and Make
where the board lives); agents get it only at Admin and are refused still: a board's agents never start sessions.
Making a board needs Editor where it is made.

## Limits

- A task stays linked to its session when that session is archived or deleted: it can't be taken into work again.
- Columns are fixed. Cards keep their order of making within a column (no manual reordering).
- A description is plain text in a field (no live co-editing): the version check keeps an edit made meanwhile.
- Stored in Pi (the backup's), not in git.
