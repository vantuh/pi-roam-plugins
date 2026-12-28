# Projects

Many projects at a glance: a colour of its own for each project, and a Projects dashboard.

## Colours

- **By itself.** Each project gets one of six colours: sky, peach, teal, pink, lime, lavender, none of them a state's.
  It follows from the projects' ids, so it is the same on every device and nothing is stored. Older projects choose
  first: a new one changes nobody's, and none are alike before the seventh. Removing or archiving an older one can move
  the others'. The idea is [Ultimate](https://github.com/HazAT/ultimate/tree/roam)'s.
- **Rail.** A project's two letters (its first two words', or a single word's first two) stand on a tile full of its
  colour in the folder's place, quieter for a project the page isn't in (while the row is hovered, the rail shows its
  fold chevron instead, as for every place). At the row's end: a square and how many agents work anywhere below it, an
  amber number of what waits for you there, and while it is folded a blue dot for an unread answer.

The coding rail's `CodingRailRows` gives a kind's rows their icon and mark; Pi Roam's coding plugin gives one for
sessions only, so the project kind (`pi.coding.project`) is free for this plugin's look.

## Areas

Top-level places (Work, Personal, Research) as roots of the coding rail, switched in one press.

- **An area** is a project right below Pi whose own **Opens with** is Coding. The coding app roots its rail at the
  highest place of the run opening with it, so once **Pi opens with another app** (Projects or Home), each area is a
  root of its own: the rail shows only its tree, Pinned only its sessions, + New makes there.
- **The switch** sits below Search in the rail's header (Elanor's segmented control, in a grey frame on the rail's
  background): **All**, then each area as its icon (by name: work a briefcase, personal a home, Obsidian or research a
  brain, else a folder); the pressed one shows its name too, filled with the theme's accent (mauve);
  the rail's root is pressed; an area named Obsidian comes last. A press opens the session you were last on in that area
  (kept per person on this device), or its start composer while there is none or that session can't be opened any more
  (archived or deleted, maybe on another device); All opens Pi in Coding, the whole tree, at the last session you had
  there.
- **Below Pi**, where Pi opens with the dashboard, anything but Pi itself (a session in Global, a thing) is handed to
  Coding in place, so it never shows the dashboard.

Set up: make the areas (New Project at Pi), Move… projects into them, set each area's Opens with to Coding (its
Settings, Manage), then Pi's to Projects (Global's Settings, Manage). The compact rail shows no header sections, so no
switch there.

## Dashboard

The **Projects** app (`vantuh.projects.dashboard`): Home's tile beside Coding opens it (the tile is the onboarding's
Show me around while that plugin is on: the first in plugin order wins), as does Switch app; an owner can make it the
start app (Preferences, This Pi, Start app). Headed **Areas**: a card for **All**, then one per area (each project right below Pi, by
name, Obsidian last; its icon and colour as in the rail), opening in Coding the session you were last on there (the
areas switch's memory), else its newest session, else the area itself (Pi for All). Each card counts what is anywhere
below it (two Selections read whole from Pi, `vantuh.projects.all` and `vantuh.projects.sessions`, each row finding
its area through its parents):

- a folder counter beside its name: its projects (subprojects) at any depth;
- its sessions, and when the newest was last active;
- how many sessions work, failed, or answered after you last read them (the rail's own status rule, `markOf`);
- how many requests of the Inbox wait for you there (a place or a session of it);
- how many terminals run in its sessions, on every machine you may use.

**Escape** goes back to the page you came from (Back), when that page is Pi's; a menu, dialog or field keeps its own
Escape.

## Limits

- Terminals: the terminals plugin keeps `MachineTerminals` in its own `own.ts`, so `terminals-mirror.ts` declares it
  again word for word. Chord checks a contract's fingerprint: after a Pi Roam update that changes it, the terminal
  counts stay 0 until the copy is brought in line.
- The Inbox's first 100 waiting requests are counted.
- Every project and session below Pi is read (page after page) before the cards show: many hundreds slow the first
  paint.
- The rail's counts read every project and session below Pi for as long as a page is open.
- Only the rail's row takes the colour: a project's title and start screen keep their look, and a session's row can't
  take its project's (the coding plugin owns the session kind's row look).
- No dev servers or git status: both would need server code.
