# Building attention

What it does for people is in `README.md`.

- `../projects/wrap.tsx` draws around `RailView` and `RailRowView`: the rail gets its model with each level's
  sessions ordered, so folds, menus, pins, renaming and `../rail-keys` work as before. If a part of ours throws, Pi Roam's own stands there.
- `wrap.tsx` also draws `../projects`' and `../team`'s rail inside this one, so `Rail` knows nothing of projects or of the
  team's group: they get levels in the order made here.
- The questions are the Inbox's (`../projects/waiting.ts`), the rest is Pi Roam's own status of a session: there is no
  server code and nothing for the agents.
- The number at a row's end is `../projects/asking.tsx`; this plugin's rail, the outermost, puts it there for all three.
- The line's indent goes by the coding rail's own CSS variables.
- The wrapping (`../projects/wrap.tsx`) and the resting rows (`../projects/still.ts`) follow Ultimate (MIT, `../THIRD_PARTY_NOTICES.md`).
- `test/rail.test.ts` runs in a browser, only when asked, on Pi Roam's own Node (26.15.1 or newer):
  `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> node --test attention/test/rail.test.ts`.
