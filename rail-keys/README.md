# Sidebar cursor

Look through your sessions without the mouse. **Sessions cursor** in the command menu puts you on the sidebar's current
session, and from there:

| Key | Does |
| --- | --- |
| Up, Down | previous or next session, shown in the chat at once |
| Home, End | first or last session |
| Enter | into that session, ready to type |
| Escape | the keyboard goes back where it was before the sidebar; the session you stepped to stays open |

Hold an arrow to run down the list: sessions you only pass aren't opened.

## Use

It is in the command menu at once. It has no key of its own; I use `Cmd+A S`. To bind one, add to
`keybindings.json` in your Pi's config folder (`~/.config/pi/server/default/` on a Mac); Pi reads it live:

```jsonc
{
	"vantuh.rail-keys.cursor": { "add": ["mod+a s"] },
}
```

## Limits

- It steps through the sessions you see, and the subagents in a [Team](../team/)'s tree: projects, other things and folded
  levels are skipped. With the sidebar
  collapsed it does nothing.
- The keys work whenever a session row has the focus, also when you got there with Tab or a click and never ran the
  command.
