# Projects

Many projects don't belong in one long list. This plugin shows one at a time, says which one it is, and takes you to any
other by a few letters.

- **The project's name** stands framed at the top of the sidebar, and only that project is below it.
- **A press on it** drops down all your projects as a tree, with a search.
- **Colours** tell projects apart before you read their names.
- **A dashboard** shows in which projects something goes on, and opens any of those sessions with one press.

## Switching

The framed row is the project you are in: the nearest one above the session or thing on the page. The sidebar, Pinned,
Archive and **New** keep to it, with the projects inside it as rows. On a page of no project the last one stays.

Press it: each project stands below the one it lies in, always in the same order, and a check marks the current one.
A project at the top with others inside it is a **Space**, if you like: `personal`, `work`. There is nothing to set up for
it, and it can be picked like any other. The cursor starts on the project you were in before, so **Enter** alone goes back
and forth. A pick opens the session you were last on in that project, or its start when there is none.

Type, and the tree keeps what you look for: a project is found by its name or by the names of those it lies in, which stay
above it, quieter. So a Space's name shows all that is in it. **Enter** takes the best match.

**All projects** shows the whole tree, and stays until you pick a project again.

What goes on elsewhere isn't lost: each project in the list has the marks of its row in the sidebar, but for its own
sessions only, as those inside it have theirs. An amber number on the closed row says how many questions wait in
projects the sidebar doesn't show.

**Switch project…** in the command menu opens the list too; where no sidebar shows (collapsed, on a phone, on Home) it
lists the projects in the command menu itself, the last used first, each with its path (`work / OPD`). It has no key of
its own. To bind one, add to `keybindings.json` in your Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi
reads it live:

```jsonc
{
	"vantuh.projects.switch": { "add": ["mod+a p"] },
}
```

All of this is the plugin's alone: turn it off, and the sidebar shows everything again. Earlier versions asked you to
change **Opens with**, and Pi keeps that setting without the plugin too: the sidebar then narrows to a project as soon as
you open a session in it. Set **Opens with** back to **Default** in each such project's Settings, and to **Coding** in
Global's.

## Colours

Each project has its letters on a tile of its own colour, one of six. There is nothing to pick or store: the colour
follows from the project, so it is the same on every device, and none is one that means a state. No two are alike before
the seventh. Deleting or archiving an older project can change the others'.

At the row's end stands what goes on anywhere below it:

- a square and how many agents work: with [theme](../theme/) four small ones, as at a session at work;
- a red square, while it is folded, for a session that failed;
- an amber number: how many questions wait for you;
- a square, while it is folded, for an answer you haven't read: green with [theme](../theme/), else in Pi's own blue.

The session that asks ends in the same amber number, wherever the sidebar shows it: in place of its own mark, also while
it works on, and beside the red one if its run failed. Once you answered or declined, its own mark is back.

## Dashboard

All your projects on one page, those in which something goes on as cards. A card has a row for each session that waits
for you, failed, works or has an answer you haven't read, in that order, with the sidebar's signs. Four show, **+N
more** unfolds the rest. The other projects stand below under **Quiet**, the one last active first; beside a name stands
its path, as `work / OPD`. The line at the top counts the signs on the whole page.

Press a session to open it, or a project's name to go to the project: to its **Main** where it has a
[Team](../team/), else as from the sidebar's list. That list always leads back to the session you were last on. **Escape**
goes back.

With [team](../team/), a task that is over counts for nothing here, on a project's row or in the list, but for a question
in it: its project shows that there is something to read once Main has answered.

The page follows what happens. While your pointer moves on it, for some seconds after, or while you go through it with
the keyboard, everything keeps its place: the signs change, and a session that has no row yet shows its sign beside its
project's name.

Open it from its tile on Home or from Switch app. An owner can make it the app Pi starts with (**Preferences → This Pi →
Start app**).

## Limits

- A press on a session of a project inside the shown one moves the sidebar on to that inner project.
- On the dashboard a project that only holds others is no more than a name beside theirs, and sessions of no project
  show, under **Global**, only while something goes on there. Subagents don't show.
- A failed session keeps its project among the cards until it runs again or you archive it, unless its task is over.
- On a touch screen the sidebar has Pi's arrow in the tile's place, so no letters or colour there.
- With the sidebar collapsed there is no name to press, only the command, and its **+** starts a session in Global.
- Which project you were in last, and on which session, is kept per device.
- With many hundreds of sessions the dashboard takes a moment to show.
- The first 100 waiting questions are counted.

The colours are an idea of [Ultimate](https://github.com/HazAT/ultimate/tree/roam)'s.
