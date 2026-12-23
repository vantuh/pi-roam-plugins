# Open changes command

Adds **Open changes** to the command menu: it shows the session's Changes pane (`pi.vcs`), as Open terminal shows
the Terminals pane. It has no default key; the Pi's `keybindings.json` binds it:

```jsonc
{
	"vantuh.changes-key.open": { "add": ["mod+a g"] },
}
```

`pi.vcs` declares no command for its pane, so the command is handled by a side entry of this plugin's own that never
opens (`opens: "open"`): only its `commands` component is used, mounted in the session view's command scope, where it
opens pi.vcs's entry by its token (`ChangesPaneToken`).
