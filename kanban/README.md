# Kanban

One board for you and your agents. You write down what should happen, an agent takes it, and you both see where it
stands: To do, In progress, Review, Done. No second list for the machine and no copying tasks into the chat.

![The board of a project](../docs/board.png)

## Use

1. **Make a board** in a project: **+ New → Board**. One per place; sessions and subprojects below see it too.
2. **Write a task**: a title, a Markdown description, files. Paste a picture or drop a file anywhere over the task.
3. **Take into work** in a task's details starts a session on it. The agent reads the task, works and moves it to
   Review. **Open session** takes you there.

   **In a project with a [team](../team/)** the button says **Give to Main**: the project's Main gets the task as your
   message and hands it on, and no session is made. **Open Main** takes you there. A task moved back to To do can be
   given to it again.
4. **You decide when it is done.** Agents are told to stop at Review and leave Done to a person.

Agents of the project's other sessions see the open tasks as well, so "take the login task" is enough. They can add,
edit and move tasks, but they never start sessions from the board. In a project without a board they know nothing of it.

Also good to know:

- Drag a card to move it, or use its **⋯** on a phone. There the columns are swiped, and a task takes the whole screen.
- Cmd/Ctrl+Enter saves a description. If an agent changed it while you wrote, the save is refused and your text stays:
  Save again replaces the agent's.
- **Copy link** opens that task over the board.
- With [dictation](../dictation/) on, the mic is there while you write a description.

## Limits

- **Unsaved text lives only while you are on the board.** It outlives closing the task (the card says "Not saved"), but
  not a reload or going to another page.
- **Pi's backup doesn't have the attachments.** The tasks are in it, the files are not. Copy
  `vantuh.kanban/attachments` in Pi's data directory too.
- A task keeps its session, also an archived one: it can't be taken into work again until that session is deleted.
- The columns are fixed, and cards stay in the order they were made.
- A file is at most 25 MB. Large pictures are shrunk to 2000 px where that makes them smaller. Closing the page in the
  middle of an upload leaves the file unfinished.
- Agents read attachments but can't add them.
