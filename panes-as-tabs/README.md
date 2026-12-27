# Panes as tabs

Wherever they are opened from (a key, the "+" menu, a tool card, a run's steps), the Terminals, Steps and Changes panes
open as a tab of the transcript's group, active, using the session's whole width, instead of a split beside or under the
chat. A pane moved out by hand afterwards stays where you put it.

The coding app places a side entry by its plugin's `placement` and has no setting for it, so `as-tabs.ts` follows the
session's area as the app stores it (the page slot `pi.coding.area`, read through a declaration of the same name and
version) and moves a pane of those that newly appeared in another group into the transcript's. A moved terminal gets
the focus back in its field (`data-terminal-input`), as the redraw takes it away. The watch is mounted by a side entry of
this plugin's own that never opens (`opens: "open"`): only its `commands` component, once per session view.

A change of the slot in Pi Roam (another version or name) leaves the panes placed as the app places them, nothing worse.

## Escape leaves Steps

Escape while the Steps tab is the one shown goes back to the chat and the composer gets the focus
(`back-to-chat.ts`, which the Terminal and Open changes keys use too: Pi Roam's own conversation opener, and the area's
`data-coding-area` to know which pane is shown). The Steps tab stays open behind it.

Escape that something else takes first is left alone: an open menu, popup or sheet (`role="dialog"`, `menu`,
`listbox`), a key already handled, or one typed into a field. With two session views side by side only the one the key
was pressed in goes back. On a phone it does nothing (the closed drawer is a dialog on the page). It is a window `keydown` listener (`steps-escape.ts`)
mounted by the same hidden entry as the area's watch.
