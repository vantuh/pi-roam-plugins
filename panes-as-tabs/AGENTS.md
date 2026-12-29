# Building panes-as-tabs

What it does for people is in `README.md`.

- The coding app places a side entry by its plugin's `placement` and has no setting for it. `as-tabs.ts` follows the
  session's area as the app stores it (the page slot `pi.coding.area`, read through a declaration of the same name and
  version in `area.ts`, which `../team` uses too) and moves a pane that newly appeared in another group into the
  transcript's. Under another name in Pi Roam the panes stay as the app places them. Another version of the slot has to be
  followed in `area.ts` at once: an old one here would stop the app from keeping any session's tabs.
- A moved terminal gets the focus back in its field (`data-terminal-input`), as the redraw takes it away.
- The watch is mounted by a side entry of this plugin's own that never opens (`opens: "open"`): only its `commands`
  component, once per session view.
- `back-to-chat.ts` goes to the chat through Pi Roam's own conversation opener and gives the composer the focus; the
  area's `data-coding-area` says which pane is shown. `../terminal-keys` and `../changes-key` bundle it too, so a change
  here is a change there.
- `steps-escape.ts` is a window `keydown` listener. It leaves Escape alone when it was handled already, typed into a
  field, or while a dialog, menu or listbox is open. On a phone the closed drawer is a dialog on the page, so it never
  acts. With two session views side by side only the one the key was pressed in goes back.
