# Building projects

What it does for people is in `README.md`.

| Where | What |
| --- | --- |
| `switcher/` | the current project at the top of the sidebar: which one it is (`current.ts`), the sidebar kept to it (`rail.tsx`), the list of all (`switcher.tsx`, `choices.tsx`), its command, and the tree and its search (`search.ts`) |
| `row/` | a project's row in the sidebar: its colour, letters and counts |
| `dashboard/` | the page of all projects with its cards and its tile on Home; what stands where is `overview.ts` |
| `asking.tsx`, `waiting.ts` | the amber number on a session that waits, and the requests it counts |
| `lists.ts`, `selections.ts` | every project and session, read once for all of the above |
| `wrap.tsx`, `escape.ts`, `whole.ts`, `row-end.module.css` | shared with our other plugins |
| `mains.ts`, `silent.ts` | where `../team` tells this plugin something |

## Colours and rows

- `row/colors.ts`: sky, peach, teal, pink, lime, lavender. It follows from the projects' ids, older projects choosing first,
  so a new one changes nobody's. After Ultimate's `hues.ts` (MIT, `../THIRD_PARTY_NOTICES.md`).
- The coding rail's `CodingRailRows` gives a kind's rows their icon and mark. Pi Roam's coding plugin gives one for
  sessions only, so the project kind (`pi.coding.project`) is free for this plugin's look. A session's row can't take
  its project's colour: the coding plugin owns that kind's row look.
- The tile is quieter for a project the page isn't in. While the row is hovered the rail shows its fold chevron instead,
  and always on a device without hover.
- The projects and sessions below Pi are read once, for as long as a page is open (`ProjectsHold` in `lists.ts`, whole:
  `whole.ts`); rows and the switcher take what is made of them from there.

## Giving parts to Pi Roam, and drawing around its own

`wrap.tsx` is for every plugin here. It lies in this folder, as shared code stays with the plugin that had it first; each
plugin that gives Pi Roam a component gets a copy at build, so it imports little.

`guarded` is the net: a component that throws is gone, or its stand-in shows, until it is mounted anew. The switcher's
stand-in shows the whole tree (`TitleGone` in `switcher/rail.tsx`): kept to a project without its name on top, the rail would
neither say where it is nor lead out. `test/net.test.ts` finds a component without the net, `test/throws.test.ts` breaks
nearly all of them in a browser.

`at-rest.ts` is for every plugin that puts something into a chat's rows late: it waits until the list stands still, as an
iPhone keeps the reader's place only then. It hears no finger that lands on a glide and holds it, as Safari sends no event
for it, but there `scrollend` comes only once that finger lifts. Pi Roam 1.13 is to keep the place in a glide too; then
see whether this can go. Gone, `data-transcript-scroller` has changes come at once again.

`wrapPart` draws around a component of Pi Roam's. Pi Roam shows one replacement of a token; so the first of ours by name
draws all of ours around the built-in part, the first outermost. A plugin with two layers around one token calls
`wrapPart` for the first by name first, else Pi Roam reports a conflict. A rail's model therefore
goes projects → team → the built-in rail, each changing only its own.

## The amber number

- `asking.tsx` puts it on the session rows, here and in `../team`, so it is there with either of them on.
  Pi Roam's `markOf` can't say it (a run that waits counts as working) and its coding plugin owns the sessions' row look,
  so the number goes around the look's mark, by the rail model's `look`.
- Both on: the outer one marks its model as numbered (a symbol the other's copy of the model keeps), and the inner one
  adds nothing and doesn't read the Inbox. Copy a model with a spread, never member by member.
- `lists.ts` reads the Inbox for the page, and gives this plugin's session rows the same requests.

## A row's end

`row-end.module.css` puts the signs of every row drawn here and in `../team` into the column of the coding rail's own, and
an arrow at a row's end onto its menu buttons. It repeats that rail's sizes (`.end`, `.status`, `.touch` in its
`rail.module.css`), so after an update of Pi Roam that moves them it has to follow: `../team/test/rail.test.ts` measures it.

## Silent sessions

- `silent.ts` is a page slot, as `mains.ts`, in which another plugin names sessions whose status says nothing any more:
  `../team` its finished tasks. `lists.ts` takes the status off their rows (`withoutStatus`) before anything is counted, so
  the rows, the switcher and the dashboard agree; the questions come from the Inbox and still count.
- Until the teams are read, as the page loads, those sessions still count.

## The sidebar's project

- `switcher/current.ts`: the project is the nearest one above the page that the person is in (`projectPath`), else the last one
  while it can be located; under All the whole tree whatever the page is in. Both are kept per person on the device, and
  only written once the stored value is read (`ready`), or a page load would lose it.
- It gives the coding rail's own view (`RailView`, drawn around by `wrap.tsx`) a model whose root is the project. Never
  narrow by **Opens with**: the coding app roots its rail at the highest place opening with it, for every page and also
  with this plugin off, so under All a click on a session narrowed the rail.
- The model changes its root once the new one's level is read (`useOnceRead`): the rail would otherwise be empty, and
  without **+ New**, for some frames at each switch, and everything below New would jump.
- `Visited` keeps, by project, when the person was last in it and the session they were last on **right** in it. A session of
  a project inside doesn't count for the one that holds it: a pick of the outer one would open the inner one. It is one
  stored record, and slots don't follow other tabs: of two windows open at once, the one that moves last keeps its visits.
- A pick opens first and sets the project after, so the page is on its way when the rail looks.
- `switcher/switcher.tsx` is Elanor's `SearchableDropdown`, on the phone too: it fits itself to the space above the keyboard. Its
  popup hands the focus to the field also after a tap, where Elanor would leave the keyboard down.
- Its items are there, in their order, before it opens and until it has faded: Elanor finds the cursor's first row by the
  order from before, and an empty list would say "Nothing found" while it fades.
- Elanor can't be told where the cursor starts: it is the value's row as the list opens, and the first item after each
  letter. So the value is the row it is to start on, not the current project (whose check and `aria-selected` are ours), and
  a query's items go round from that row: drawn as the tree, each with its `index` among them, so the arrows still go as the
  eye does. Without a query they stay as the tree, or letters typed on the closed row would pick another one. The current
  project and the visits stay as they were while the list is drawn, or the cursor would jump as it fades.
- An option of a list box has no level, so each row says its path to a screen reader ("in work / OPD").
- `switcher/search.ts` ranks with Pi Roam's `rankLabel`, so a query finds here what it finds in the command menu. That one lists the
  last used first; the tree has the Selection's order, by name, and among equals its cursor too takes the last used.
- `row/counts.ts` counts twice: all below a project for its row in the sidebar, and for the switcher only what no project
  inside it holds.
- The command opens the dropdown a task later: the command menu runs a pick just before its history entry's `popstate`,
  which closes every open popup. Where no sidebar shows it answers a page for the command menu, without All: that is a
  state of the sidebar alone.
- The compact rail shows no header sections, so no name there.
- The title's frame is an inset shadow in the `border-edge` token (surface1 with `../theme`): a border would move the icon
  and the arrow out of the rows' columns. The one row of Search and New above it is the theme's (`../theme/head.module.css`).

## Dashboard

- `dashboard/overview.ts` says what stands where, pure, from what `lists.ts` holds for the page anyway: a session counts at its
  nearest project alone, and what lies in no project (or in one the reader isn't in) at Global, Pi's own place.
- While a hand is on the page (`still.ts`) the places stay as drawn (`keptLayout`) and only the signs
  are live. What has no row then has its sign in its project's link (`restOf`), as a question has that is in a
  folded row or that no listed session asks.
- The cards fill the columns by the grid's own placing: each takes the column free first, so the order of the page is the
  order on the screen, and unfolding one never moves it to another column, as CSS columns would. A card spans its height
  in 0.25rem rows, counted in `cards.tsx`: change a row's height there and in the stylesheet together.
- A project's link opens its main session where one is named (`mains.ts`) and listed right in the project, else what a
  pick in the switcher does (`useStartOf`), and picks the project; a session's only opens it, so All projects stays. The
  switcher and its command never read `mains.ts`: a pick there leads back to where one was.
- `mains.ts` is a page slot by project that another plugin fills through a declaration of its own copy of the file
  (`../team/sidebar/mains.tsx`), so nothing here imports from `../team`. It isn't stored: with that plugin off nothing is named.
- Escape goes back to where the person came from. Nothing on the page needs the focus, so it is heard on the window
  (`escape.ts`), and leaves alone what somebody else takes.
- Where Pi opens with the dashboard, anything below it but Pi itself (a session in Global, a thing) is handed to Coding
  in place, so it never shows the dashboard.
- The app `vantuh.projects.dashboard`. Home shows its tile beside the other plugins'.

## Tests

`test/switcher.test.ts`, `test/dashboard.test.ts`, `test/asking.test.ts` (the amber number with this plugin,
`../team` and both) and the other browser tests run only when asked:
`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

`test/drawer.ts` opens a phone's sidebar for the browser tests of every plugin, and waits until it stands still.
`test/repository.ts` copies some of the plugins into a repository of their own for a test server; the other plugins' tests
use it too. It has no folder of its own at the top, as `package.json` would have to exclude that from the plugins, and any
edit of `package.json` asks for a new install of them all.
