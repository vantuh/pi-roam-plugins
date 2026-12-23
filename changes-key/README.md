# Open changes command

Adds **Open changes** to the command menu: it shows the session's Changes pane (`pi.vcs`), as Open terminal shows
the Terminals pane. It has no default key; the Pi's `keybindings.json` binds it:

```jsonc
{
	"vantuh.changes-key.open": { "add": ["mod+a g"] },
}
```

The file is kept in the dotfiles: edit `~/dotfiles/home/dot_config/pi/server/default/keybindings.json` and run
`chezmoi apply`, never the applied copy in `~/.config/pi/server/default/` (Pi Roam reads it live). All of the Pi's keys
sit behind one `Cmd+A` prefix there.

`pi.vcs` declares no command for its pane, so the command is handled by a side entry of this plugin's own that never
opens (`opens: "open"`): only its `commands` component is used, mounted in the session view's command scope, where it
opens pi.vcs's entry by its token (`ChangesPaneToken`).

Pressed again while the Changes pane is the one shown, it goes back to the chat: the chat's tab is pressed and the
composer gets the focus (`back-to-chat.ts`, reading the area's `data-coding-area` and `data-pane-tab`). On a phone it
only opens the pane.

**Escape** while the Changes pane is shown goes back to the chat the same way (`escape-back.ts`); a menu, dialog or
field (a review comment) keeps its own Escape.

## Changes open side by side

pi.vcs starts its Changes pane in the Unified layout every time it mounts and has no setting for it, so
`split-changes.ts` presses the pane's Split item (`data-vcs-layout="split"`) once when it appears in the session's
frame. Picking Unified by hand afterwards stays until the pane opens again.
