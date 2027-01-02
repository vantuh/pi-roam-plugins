# Kanban

One board for you and your agents. You write down what should happen, an agent takes it, and you both see where it
stands: To do, In progress, Review, Done. No second list for the machine and no copying tasks into the chat.

![The board of a project](../docs/board.png)

## Use

1. **Make a board** in a project: **+ New → Kanban board**. One per place; sessions and subprojects below see it too.
2. **Write a task**: a title, a Markdown description, files. Paste a picture or drop a file anywhere over the task.
3. **Take into work** in a task's details starts a session on it. The agent reads the task, works and moves it to
   Review. **Open session** takes you there.

   **In a project with a [team](../team/)** the button says **Give to Main**: the project's Main gets the task as your
   message and hands it on, and no session is made. **Open Main** takes you there. A task moved back to To do can be
   given to it again.

   From then on the task shows how the work stands, beside its title: an amber number when something waits for you, or
   "stopped", "working", "checking", "landed". Its details list each piece of work; a press opens it. It moves by itself
   too: to In progress when work starts, to Review once all of it is over and something landed. If you take it out of In
   progress meanwhile, it stays where you put it until new work starts for it. It never moves into Done or out of it by
   itself.
4. **You decide when it is done.** Agents are told to stop at Review and leave Done to a person.

Agents of the project's other sessions see the open tasks as well, so "take the login task" is enough. They can add,
edit and move tasks and attach files, but they never start sessions from the board. In a project without a board they
know nothing of it.

**Pictures of what changed** can come from an agent: a screen before and after, a report. They stand among the task's
files, marked "by an agent", and open large on a press.

Also good to know:

- Drag a card to move it, or use its **⋯** on a phone. There the columns are swiped, and a task takes the whole screen.
- Cmd/Ctrl+Enter saves a description. If an agent changed it while you wrote, the save is refused and your text stays:
  Save again replaces the agent's. A title is saved as you leave it; if somebody renamed the task meanwhile, you are told
  how: Enter replaces theirs, **Use theirs** gives yours up.
- **What you haven't saved stays,** also when you close the task (the card says "Not saved"), go to another page or
  reload, until you save it or press Cancel. If the task is deleted meanwhile, the board says so and lets you copy your
  text.
- If handing a task over fails, press the button again: nobody gets the message twice.
- **Copy link** opens that task over the board.
- With [dictation](../dictation/) on, the mic is there while you write a description. What waits for the connection waits
  for its own task: press Edit there to see it.

## Limits

- **Unsaved text is only on the device you wrote it on.** Files picked for a new task don't outlive a reload. If you
  write in two tabs of one browser, a reload finds only what the last of them kept.
- An agent that renames a task replaces the title it has, also one you gave it a moment ago.
- **Pi's backup doesn't have the attachments.** The tasks are in it, the files are not. Copy
  `vantuh.kanban/attachments` in Pi's data directory too.
- A task keeps its session, also an archived one: it can't be taken into work again until that session is deleted.
- The columns are fixed, and cards stay in the order they were made.
- A file is at most 25 MB. Large pictures are shrunk to 2000 px where that makes them smaller. Closing the page in the
  middle of an upload leaves the file unfinished.
- An agent attaches a file from the machine it works on, no folder and no symbolic link. It can't delete one.
