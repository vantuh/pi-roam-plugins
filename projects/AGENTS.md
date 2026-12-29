# Building projects

What it does for people is in `README.md`.

## Colours and rows

- `colors.ts`: sky, peach, teal, pink, lime, lavender. It follows from the projects' ids, older projects choosing first,
  so a new one changes nobody's. After Ultimate's `hues.ts` (MIT, `../THIRD_PARTY_NOTICES.md`).
- The coding rail's `CodingRailRows` gives a kind's rows their icon and mark. Pi Roam's coding plugin gives one for
  sessions only, so the project kind (`pi.coding.project`) is free for this plugin's look. A session's row can't take
  its project's colour: the coding plugin owns that kind's row look.
- The tile is quieter for a project the page isn't in. While the row is hovered the rail shows its fold chevron instead,
  and always on a device without hover.
- The counts read every project and session below Pi for as long as a page is open (`whole.ts`).

## Drawing around Pi Roam's parts

`wrap.tsx` is for every plugin here that draws around a component of Pi Roam's (also `../attention`, `../team`). Pi Roam
shows one replacement of a token; so the first of ours by name draws all of ours around the built-in part, the first
outermost. A plugin with two layers around one token calls `wrapPart` for the first by name first, else Pi Roam reports a
conflict. A rail's model therefore goes attention → projects → team → the built-in rail, each changing only its own.

## The amber number

- `asking.tsx` puts it on the session rows, here, in `../attention` and in `../team`, so it is there with any of them on.
  Pi Roam's `markOf` can't say it (a run that waits counts as working) and its coding plugin owns the sessions' row look,
  so the number goes around the look's mark, by the rail model's `look`.
- Several of ours on: the outermost marks its model as numbered (a symbol the others' copies of the model keep), and those
  further in add nothing and don't read the Inbox. Copy a model with a spread, never member by member.
- `project-row.tsx` reads the Inbox for the page, and gives this plugin's session rows the same requests.

## Areas

- An area is any project right below Pi. The picked one (or All) is kept per person on the device; the page being in
  another area wins over it, except under All.
- `area-model.ts` gives the coding rail's own view (`RailView`, drawn around by `wrap.tsx`) a model whose root is the
  area. Never narrow by **Opens with**: the coding app roots its rail at the highest place opening with it, for every page
  and also with this plugin off, so under All a click on a session narrowed the rail.
- Where Pi opens with the dashboard, anything below it but Pi itself (a session in Global, a thing) is handed to Coding
  in place, so it never shows the dashboard.
- The last session of an area is kept per person on the device; one that can't be opened any more is skipped (the area's
  start composer in the rail; on the dashboard its newest session, else the area).
- The order is `Workspace.children`'s, which is by id and so by making, with Obsidian moved last, here and on the
  dashboard. The comments saying "by name" are what was meant.
- The compact rail shows no header sections, so no switch there. The switch is Elanor's segmented control; its fill is
  the theme's accent.

## Dashboard

- The app `vantuh.projects.dashboard`. Home shows its tile beside the other plugins'.
- Two Selections are read whole from Pi, page after page (`vantuh.projects.all`, `vantuh.projects.sessions`), each row
  finding its area through its parents. The statuses follow the rail's own rule (`markOf`), the waiting requests are the
  Inbox's (`waiting.ts`, also used by `../attention`).
- Terminals: the machines are those Pi itself has (`useMachines(PI_WORKSPACE)`). The terminals plugin keeps
  `MachineTerminals` in its own `own.ts`, so `terminals-mirror.ts` declares it again word for word. Chord checks a
  contract's fingerprint: after a Pi Roam update that changes it, the counts stay 0 until the copy is brought in line.
- No dev servers or git status: both would need server code.

## Tests

`test/areas.test.ts`, `test/asking.test.ts` (the amber number with each combination of the three plugins) and the other
browser tests run only when asked:
`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.
