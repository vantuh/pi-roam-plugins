# Terminal key

Adds **Terminal (new if none)** to the command menu, with no default key; the Pi's `keybindings.json` binds it:

```jsonc
{
	"vantuh.terminal-keys.terminal": { "add": ["mod+a t"] },
}
```

The file is kept in the dotfiles: edit `~/dotfiles/home/dot_config/pi/server/default/keybindings.json` and run
`chezmoi apply`, never the applied copy in `~/.config/pi/server/default/` (Pi Roam reads it live). All of the Pi's keys
sit behind one `Cmd+A` prefix there.

- It shows the session's Terminals pane (its newest running terminal, as Open terminal does). Where the session has
  no terminal it presses the pane's New terminal for you instead of leaving the empty state; where the pane shows a
  terminal that ended, its Start again (a new terminal in its place, the ended one removed). Then the focus goes into
  the terminal, so you type into it at once (`terminal-focus.ts`).
- When the shown terminal's program ends (Ctrl+D, `exit`), it is removed from the session's terminals and the
  Terminals tab closes, so the chat (or the view focused before it) shows again (`terminal-exit.ts`). If you were
  typing in that terminal, the composer gets the focus once the chat shows. The next Terminal starts a new one. On a
  phone (a switcher and chips, no ×) the ended terminal stays.

The command and the watch are a side entry of this plugin's own that never opens (`opens: "open"`): only its
`commands` component is used, mounted in the session view's command scope. pi.terminals keeps its list and its field to
itself, so the rest reads its `data-` marks and presses its buttons (`data-terminals-empty`, `data-terminals-new`,
`data-terminals-again`, `data-terminal-state`, `data-terminal-input`, `data-terminals-kill`) and the area's tab ×
(`data-pane-close`). A change of them in Pi Roam leaves the pane as it behaves on its own, nothing worse.

Pressed again while the Terminals pane is the one shown, it goes back to the chat, on a phone too, and the
composer gets the focus (`useBackToChat`, bundled from `../panes-as-tabs/back-to-chat.ts`; that plugin need not be on).
