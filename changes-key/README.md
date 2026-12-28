# Open changes command

What did the agent change? One key to look, the same key to go back to the chat.

- **Open changes** in the command menu shows the session's Changes pane. Pi has the pane but no command for it.
- Run it again while the pane is shown and you are back in the chat, ready to type. **Escape** does the same.
- Changes open **side by side**, old on the left, new on the right. Pick Unified by hand and it stays until the pane
  opens again.

## Use

It is in the command menu at once. It has no key of its own; I use `Cmd+A G`. To bind one, add to
`keybindings.json` in your Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi reads it live:

```jsonc
{
	"vantuh.changes-key.open": { "add": ["mod+a g"] },
}
```

## Limits

- Escape works in a wide window only. On a phone or in a narrow one, run the command again.
- Escape inside a menu, a dialog or a review comment keeps its own meaning.
