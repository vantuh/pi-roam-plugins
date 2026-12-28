# Terminal key

One key into the terminal, the same key back to the chat. No looking for a pane, no empty screen with a button on it.

- **Terminal (new if none)** in the command menu puts you in the session's terminal: the one its tab showed last, else
  the newest running. With none it starts one.
- Run it again while the terminal is shown and you are back in the chat, ready to type.
- **Ctrl+D or `exit`** ends the terminal, closes its tab and brings you back to the chat, or to the pane you came from.

## Use

It is in the command menu at once. It has no key of its own; I use `Cmd+A T`. To bind one, add to
`keybindings.json` in your Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi reads it live:

```jsonc
{
	"vantuh.terminal-keys.terminal": { "add": ["mod+a t"] },
}
```

On a Mac a held letter, such as `j` in nvim, doesn't repeat until you turn that on:
[how](../docs/terminal-key-repeat.md).

## Limits

- A terminal that ends while you look at it goes **with its output**, also when the program failed and when an agent
  opened it. What it printed last is gone.
- On a phone an ended terminal stays.
