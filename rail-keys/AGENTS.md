# Building rail-keys

What it does for people is in `README.md`.

- pi.coding gives its rail no keyboard moves and no API for its rows, so `cursor.ts` reads its marks on the page
  (`data-coding-rail-scroll`, `data-coding-row`, `data-coding-item-of`, `data-coding-pinned-item`, `aria-current`) and
  opens a row by clicking its link. A change of them in Pi Roam leaves the command doing nothing.
- `../team` marks its subagents' links with `data-vantuh-helper` (`<session>:<conversation>`); they are stepped through too.
- A row's session opens 120 ms after the last press; the focus is held on the row for 2 seconds, as the opening session
  would take it. After the command too: Pi's command menu gives the focus back once more just after it ran a pick.
- What had the focus last outside the sidebar (`data-coding-sidebar`) and any dialog, while nothing was held, is where
  Escape goes back to: on the way in, Tab passes the sidebar's own buttons, and the command menu is a dialog.
- The keydown listener is on the document for the page's whole life and acts whenever a session row has the focus: there
  is no "cursor on" state. A pointer press or another key only cancels the pending open, the hold and the wait for a
  message field after Enter.
