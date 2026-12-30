# Panes as tabs

A terminal squeezed under a chat is too small for both. With this plugin a session's Terminals, Steps and Changes open
as a tab beside the chat, at the session's whole width, however you open them. One thing at a time, all of it, and a key
to go in and come back.

- **Terminal (new if none)** puts you in the session's terminal: the one its tab showed last, else the newest running.
  With none it starts one. Pi has commands to open the pane and to start a terminal; this is both in one key.
- **Open changes** shows what the agent changed, **side by side**, old on the left, new on the right. Pi has the pane
  but no command for it, and starts it in Unified each time. Pick Unified by hand and it stays until the pane opens
  again.
- **Run either again** while its pane is shown and you are back in the chat, ready to type. **Escape** does the same in
  Changes and Steps. The tab stays open behind it.
- **Ctrl+D or `exit`** in a terminal you opened closes it with its tab and brings you back to the chat, or to the pane
  you came from. One that ends in an error, or that an agent opened, stays with what it printed. From the chat the key
  then starts a new one beside it; remove the old one with the × in the list on the right.
- A pane you move out by hand stays where you put it.

## Use

Both commands are in the command menu at once. They have no keys of their own; I use `Cmd+A T` and `Cmd+A G`. To bind
them, add to `keybindings.json` in your Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi reads it live:

```jsonc
{
	"vantuh.terminal-keys.terminal": { "add": ["mod+a t"] },
	"vantuh.changes-key.open": { "add": ["mod+a g"] },
}
```

The names are those of two plugins this one took in; the lines you had for them go on working.

On a Mac a held letter, such as `j` in nvim, doesn't repeat until you turn that on:
[how](https://github.com/vantuh/pi-roam-plugins/blob/main/docs/terminal-key-repeat.md).

## Limits

- `exit` hands on the result of the command before it. If that one failed, the terminal stays; Ctrl+D closes it all the
  same.
- On a phone an ended terminal always stays. To go on after one that failed or was an agent's, press Start again here
  under it, or New terminal in the list at the top.
- On a phone and in a narrow window Escape does nothing: run the command again.
- Escape inside a menu, a dialog or a field, such as a review comment, keeps its own meaning.
