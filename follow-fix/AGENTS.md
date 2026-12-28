# Building follow-fix

What it does for people is in `README.md`.

- The bug is in pi.transcript: `list/gesture.ts` calls `up()` at every wheel event with `deltaY < 0`, and
  `list/plain-list.tsx` lets go of the end there, before knowing whether the list scrolls at all. At the end a scroll
  down sends no scroll event, so nothing takes it back.
- `accidental-wheel.ts` stops such events in the capture phase on the document, so the list never hears them; the
  browser scrolls all the same. After a slip it sends the list a `touchend`, which makes a list within 4 px of its end
  follow again: a mouse button let go anywhere on the page does the same, so a test must not click after its wheel move.
- It leans on the mark `data-transcript-scroller`. A change of it in Pi Roam leaves Pi's own behaviour.
- `test/follow.test.ts` runs in a browser, only when asked (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`).
  Its last case is Pi Roam without the plugin. After raising the `@earendil-works/pi-roam` dev dependency, run it: once
  that case fails, the bug is fixed and this folder can go, with its row in the root README.
