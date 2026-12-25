# Tags

Ported from pi-durable-agent's `tags` extension, reshaped for Pi Roam: your own colour tags on sessions.
Off by default: turn it on in the Plugins page.

- **Putting them on.** A session's row menu in the coding rail (right click or ⋯) has **Tags…**, opening a sheet with a
  switch per tag. Only you see your tags.
- **Names.** The same sheet renames the tags (Enter, or closing the sheet, saves). A tag's name follows you to every
  browser (a preference); a blank name goes back to the colour's.
- **Rail.** A Tags section below Pinned groups the sessions by tag, each tag with its dot and name, newest activity
  first; a tag with no sessions shows nothing.

## Why colours

A Pi Roam mark (a person's own value on a row) holds a flag, a number or a text, and a Selection (the lists the rail
draws) keeps rows by one mark's value. So the tags are a fixed set of eight colours, each a flag mark
(`vantuh.tags.<colour>`) with its Selection; the names are the person's preference `vantuh.tags.names`.

## Limits

- The rail's row of a session can't show its tags: the built-in row view can only be replaced whole.
- A session in a tag's group also stays in the tree (Pinned's sessions leave it; that hook isn't public).
