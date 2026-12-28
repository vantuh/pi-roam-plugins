# Who needs you

The sidebar's sessions in the order they need you, each saying why. The ideas are Ultimate's
([`ultimate.shell`](https://github.com/HazAT/ultimate/tree/roam/plugins/shell), MIT), drawn around Pi Roam's own rail
instead of replacing it. Off until you turn it on, on the Plugins page.

## In the sidebar

- **Order.** In every place: sessions whose agent asks you something, then those that failed in the last day, then those
  at work, then the rest; alike ones by their newest activity, as Pi Roam has them. Pinned keeps its own order.
- **Rows stay under your hand.** While the pointer or the keyboard's focus is in the sidebar no row changes its place; it
  does once you leave, or after the pointer has rested for 5 seconds. A new session stands on top meanwhile.
- **A line under the name** says why a session stands out, at most two lines, whole in its tooltip; a press on it opens
  the session:

  | Line | Means | At the row's end |
  | --- | --- | --- |
  | bright | the newest question its agent asks you (its first line) | an amber number: how many wait |
  | red | why its run failed (for a day) | Pi Roam's red dot |

Amber is only ever what waits for you: `vantuh.projects` has the same number on a project.

## How it works

`wrap.tsx` draws around `RailView` and `RailRowView`: the rail gets its model with each level's sessions ordered and the
number in the session rows' mark, so folds, menus, pins, renaming and `vantuh.rail-keys` work as before. If a part of ours
throws, Pi Roam's own stands there. The questions are the Inbox's (`../projects/waiting.ts`), the rest is Pi Roam's own status of a session: there is no server code
and nothing for the agents.

## Limits

- The first 100 waiting requests are read.
- The line's indent goes by the coding rail's own CSS variables: a Pi Roam update can shift it.

## Tests

`attention/test/rail.test.ts` runs in a browser, only when asked, on Pi Roam's own Node (26.15.1 or newer):
`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> node --test attention/test/rail.test.ts`.
