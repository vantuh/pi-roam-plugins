# Memory

What a project's agents have to know next time, and no file says: how you like to work, a decision and its reason, a
lesson from something that went wrong. Agents write it down as short notes. Each new session of the project starts with the
list, so you don't have to say it twice.

## Use

1. **Make one:** **+ New → Memory** in a project. It stands in the sidebar with a brain. There is one per project; without
   it, agents there know nothing of this plugin.
2. **Tell an agent "Remember: …".** They also write by themselves what a later session would get wrong. A note is a
   decision, a fact or a lesson, with one line and a text.
3. **Look through it** on its page, a line for each note. Press one to read it whole and see when it last changed; there you
   can copy it as Markdown or forget it. **Copy all as Markdown** takes every one, whole.

**With a [team](../team/)** in the project the memory is there by itself, and only Main writes it. Everybody else there
reads.

## Who reads, who writes

| | Reads | Writes |
| --- | --- | --- |
| The agent of each session right in the project | yes | yes; with a team, Main alone |
| Its subagents | no | no |
| Sessions of a project below, or above | no: that project can have a memory of its own | no |
| People who may see the project | yes, and copy | no; an editor can forget a note |

The notes are for whoever reads the project's sessions, so no secrets belong there; agents are told so.

## What it costs

An agent reads one line for each note with its instructions, and a note's text only when it needs it. What changes during a
long chat it hears with your next message, so the model doesn't have to read the chat anew.

## Limits

- 150 notes, each with a line of up to 160 and a text of up to 2,500 characters. When it is full, an agent has to merge or
  delete some.
- People can't write or change a note themselves; tell an agent.
- Deleting the Memory deletes its notes. With a team, it isn't made again by itself: **+ New → Memory** makes an empty one.
- With the plugin off, agents know nothing of the notes and the row in the sidebar is gone. The notes stay and are there
  again once it is on. Until then a chat may show an empty message where an agent was told of a change.
- They are in Pi's own store, and so in Pi's backup. Nothing leaves the machine but what agents read, which goes to their
  model as the rest of the chat does.

After the memory of [Ultimate](https://github.com/HazAT/ultimate/tree/roam).
