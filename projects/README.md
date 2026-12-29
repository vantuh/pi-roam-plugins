# Projects

Many projects don't belong in one long list. This plugin shows one at a time, says which one it is, and takes you to any
other by a few letters.

- **The project's name** stands at the top of the sidebar, and only that project is below it.
- **A press on it** drops down a search over all your projects.
- **Colours** tell projects apart before you read their names.
- **A dashboard** shows what goes on in each area.

## Switching

The row under Search is the project you are in: the nearest one above the session or thing on the page. The sidebar,
Pinned, Archive and **+ New** keep to it, with the projects inside it as rows. On a page of no project the last one stays.

Press the row and type. A project is found by its name or by the name of the project it is in, which stands quietly
beside it. Before you type, the ones you used last come first. The arrow keys start at the current
one, so Down and **Enter** go back to the project before. A pick opens the session you were last on in that project, or
its start when there is none.

**All projects** shows the whole tree, and stays until you pick a project again.

What goes on elsewhere isn't lost: each project in the list has the same marks as its row in the tree, and an amber number
on the closed row says how many questions wait in projects the sidebar doesn't show.

**Switch project…** in the command menu opens the list too; where no sidebar shows (collapsed, on a phone, on Home) it
lists the projects in the command menu itself. It has no key of its own. To bind one, add to `keybindings.json` in your
Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi reads it live:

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

- a square and how many agents work;
- an amber number: how many questions wait for you;
- a blue mark, while it is folded, for an answer you haven't read.

The session that asks ends in the same amber number, wherever the sidebar shows it: in place of its own mark, also while
it works on, and beside the red one if its run failed. Once you answered or declined, its own mark is back.

## Dashboard

A card for All and one per area, a project at the top level: how many projects, sessions and terminals it has, what works,
failed, waits for you or is unread. A press opens the session you were last on there, **Escape** goes back. A card's icon
goes by the area's name: a briefcase for work, a home for personal, a brain for research or Obsidian, else a folder.

Open it from its tile on Home or from Switch app. An owner can make it the app Pi starts with (**Preferences → This Pi →
Start app**).

## Limits

- A press on a session of a project inside the shown one moves the sidebar on to that inner project.
- On the dashboard areas stand in the order you made them, one named Obsidian last.
- On a touch screen the sidebar has Pi's arrow in the tile's place, so no letters or colour there.
- With the sidebar collapsed there is no name to press, only the command, and its **+** starts a session in Global.
- Which project you were in last, and on which session, is kept per device.
- Terminals are counted on the machines available in all of Pi, not on one added to a single project.
- With many hundreds of sessions the dashboard takes a moment to show.
- The first 100 waiting questions are counted.

The colours are an idea of [Ultimate](https://github.com/HazAT/ultimate/tree/roam)'s.
