# Building panes-as-tabs

What it does for people is in `README.md`.

- **It was three plugins.** `terminal-keys` and `changes-key` went into this one. Their commands keep their ids
  (`vantuh.terminal-keys.terminal`, `vantuh.changes-key.open`), because people's `keybindings.json` names them: under a
  new id a bound key does nothing, without a word. Don't tidy them.
- **All of it is mounted by one side entry** that never opens (`opens: "open"`): only its `commands` component, once per
  session view, inside its side area and command scope. `../team` reads the entry's name (`vantuh.panes-as-tabs.watch`)
  to know that this plugin is on.
- **Pi's terminals or changes plugin may be off,** so `requires` names neither: `web.tsx` mounts each half only where
  `SessionParts` has its pane.
- **`as-tabs.ts`:** the coding app places a side entry by its plugin's `placement` and has no setting for it. So this
  follows the session's area as the app stores it (the page slot `pi.coding.area`, read through a declaration of the
  same name and version in `area.ts`, which `../team` uses too) and moves a pane that newly appeared in another group
  into the transcript's. Under another name in Pi Roam the panes stay as the app places them, and Changes in Unified.
  Another version of the slot has to be followed in `area.ts` at once: an old one here would stop the app from keeping
  any session's tabs.
- **`back-to-chat.ts`** goes to the chat through Pi Roam's own conversation opener and gives the composer the focus; the
  area's `data-coding-area` says which pane is shown.
- **`escape.ts`** hears Escape on the window (`../projects/escape.ts`): Steps and Changes hold no focus of their own to
  hear it on. It is left alone when it was handled already, typed into a field, or while a dialog, menu or listbox is open. On a
  phone and in a narrow window the closed drawer is a dialog on the page, so it never acts. With two session views side
  by side only the one the key was pressed in goes back.
- **`terminal-focus.ts`** is the one hold of the terminal's focus, for the key and for a pane that `as-tabs.ts` moved,
  whose redraw leaves the focus behind. The pane opens without naming a terminal, so Pi Roam shows the one its open tab
  showed last, else the newest running.
- **`terminal-exit.ts`** closes only a terminal seen ending while it was shown, that a person opened, with exit code 0
  or right after their Ctrl+D (a shell then hands on the code of the last command). The page's marks say neither who
  opened a terminal nor, but in words, its code. So `terminals.ts` declares pi.terminals' own object once more and reads
  its list. Chord takes the copy only while all of it is the same as Pi's; else there are no rows and every ended
  terminal stays. Pi's own pane doesn't mind. `test/terminal-ends.test.ts` shows it at once: compare with Pi's
  `plugins/terminals/own.ts`.
- **pi.terminals keeps its field and its buttons to itself,** so the rest reads its `data-` marks and presses its
  buttons (listed atop `terminal-focus.ts` and `terminal-exit.ts`) and the area's tab × (`data-pane-close`). A change of
  them leaves the pane as it behaves on its own. On a phone Remove is in the switcher's closed menu and the tab's × has
  another mark (`data-coding-chip-close`), so nothing is closed there.
- **`split-changes.ts`** presses the pane's Split item (`data-vcs-layout="split"`), as pi.vcs has no setting for it. The
  button comes once the repository was read, so the frame is watched, but only while the pane is shown.
