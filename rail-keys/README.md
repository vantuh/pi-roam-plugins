# Sidebar cursor

Adds **Sessions cursor** to the command menu: the focus goes to the sidebar's row of the session shown (else its first
session), and from there:

- **Up / Down**: the previous / next session row; the session shows in the chat at once (120 ms after the last press,
  so holding the key doesn't open every session on the way), the focus stays in the sidebar.
- **Home / End**: the first / last session row.
- **Enter**: into the shown session's composer.
- **Escape**: back where the focus was before the command.

Only session rows are stepped through (Pinned's and the places' levels, as shown): projects and things are skipped,
and folded levels too. A pointer press or any other key ends the cursor. With the sidebar collapsed it does nothing.

No default key; the Pi's `keybindings.json` binds it:

```jsonc
{
	"vantuh.rail-keys.cursor": { "add": ["mod+a s"] },
}
```

The file is kept in the dotfiles: edit `~/dotfiles/home/dot_config/pi/server/default/keybindings.json` and run
`chezmoi apply`.

pi.coding gives its rail no keyboard moves and no API for its rows, so `cursor.ts` reads its marks on the page
(`data-coding-rail-scroll`, `data-coding-row`, `data-coding-item-of`, `data-coding-pinned-item`, `aria-current`) and
opens a row by clicking its link. A change of them in Pi Roam leaves the command doing nothing.
