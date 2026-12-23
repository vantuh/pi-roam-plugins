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
