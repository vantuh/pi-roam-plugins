# Who needs you

Many agents, one of you. The sidebar puts first the sessions that need you, and each says why, so you never open them
one by one to find out. **Off until you turn it on**, on the Plugins page.

- **Order.** In every place: sessions that ask you something, then those that failed in the last day, then those at
  work, then the rest. Alike ones go by their newest activity, as in Pi. Pinned keeps its own order.
- **Rows stay under your hand.** While the pointer or the keyboard is in the sidebar no row moves. It does once you
  leave, or after the pointer has rested for 5 seconds. A new session stands on top meanwhile.
- **A line under the name** says why a session stands out. A press on it opens the session:

  | Line | Means | At the row's end |
  | --- | --- | --- |
  | bright | the newest question its agent asks you | an amber number: how many wait; no other mark, but the red one beside it if its run failed |
  | red | why its run failed | Pi's red mark |

Amber is only ever what waits for you: [projects](../projects/) has the same number on a project, and on a session with this
plugin off.

Everything else in the sidebar works as before: folds, menus, pins, renaming. Turned off, Pi's own order is back.

## Limits

- The first 100 waiting requests are read.
- The line's indent follows Pi's own layout: an update of Pi can shift it.

The ideas are [Ultimate](https://github.com/HazAT/ultimate/tree/roam/plugins/shell)'s, drawn around Pi's own sidebar
instead of replacing it.
