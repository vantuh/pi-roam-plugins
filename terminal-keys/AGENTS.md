# Building terminal-keys

What it does for people is in `README.md`.

- The command and the watch are a side entry of this plugin's own that never opens (`opens: "open"`): only its
  `commands` component is used, mounted in the session view's command scope.
- pi.terminals keeps its list and its field to itself, so the rest reads its `data-` marks and presses its buttons
  (`data-terminals-empty`, `data-terminals-new`, `data-terminals-again`, `data-terminal-state`, `data-terminal-input`,
  `data-terminals-kill`) and the area's tab × (`data-pane-close`). A change of them in Pi Roam leaves the pane as it
  behaves on its own.
- The pane opens without naming a terminal, so Pi Roam shows the one its open tab showed last, else the newest running.
- `terminal-focus.ts`: with no terminal it presses New terminal, on an ended one Start again (a new terminal in its
  place, the ended one removed), then focuses the field.
- `terminal-exit.ts`: when the shown terminal turns `ended`, it presses its Remove, waits until it is gone (2 s at most)
  and closes the tab, whatever the exit code and whoever opened it, also while other terminals run. If the person was
  typing there, the composer gets the focus once the chat shows. What shows is the
  pane focused before, not always the chat.
- On a phone neither happens, for two reasons: Remove is in the switcher's closed menu, and the tab's × has another mark
  (`data-coding-chip-close`).
- Going back is `useBackToChat`, bundled from `../panes-as-tabs/back-to-chat.ts`; that plugin need not be on.
