# Chat follow fix

**Temporary.** This works around a bug in Pi Roam (seen in 1.12.0) and goes once Pi Roam fixes it.

The chat follows an answer while you are at its end. But any touch of the touchpad that points up made it stop, also one
that moved nothing you could see: the answer grew below the screen, and only the arrow button brought it back. With this
plugin the chat keeps following after:

- a slip of the finger, up to 3 pixels up;
- scrolling a wide code block or table sideways while the finger drifts up a little;
- scrolling up in a box inside the chat that has a scroll of its own.

Scroll the chat up for real and it stays where you left it, as before.

## When to delete it

After an update of Pi Roam, turn this plugin off and, while an answer is being written, scroll a wide code block sideways
and move two fingers up by a hair. If the chat still follows, delete the plugin.

## Limits

- Only a touchpad and a mouse wheel. On a phone Pi's own behaviour stays.
- Sending a message while you are scrolled up doesn't take you to the end. Pi Roam works that way.
- Scroll with a mouse wheel from a box inside the chat straight on into the chat while an answer is being written, and
  the chat may hold on to its end until you pause for a moment.
