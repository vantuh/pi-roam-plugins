# Building limits

What it does for people is in `README.md`. A token never goes to the page: keep it so.

| Where | What |
| --- | --- |
| `page/` | the two looks, the sheet of limit resets, and what a page keeps and asks |
| `providers/` | a reader per provider, and what they share |
| `worker.ts` | on a session's worker: when to read with Pi's logins, and spending a reset with one |
| `server.ts` | the newest readings (`readings.ts`), Kiro's, and the desk for spending (`spends.ts`) |
| `own.ts` | what the workers and the server say to each other |
| `programs.ts` | finds a program as a terminal would; other plugins may import it |

## The two looks

The person's preference `vantuh.limits.look` (`rail` by default, `composer`). The look not picked reads nothing.

- **Rings** (`page/rings.tsx`). The rail's foot has no slot: a rail section that draws nothing in place portals them into
  `[data-coding-rail-foot]`, and CSS `order` places them: midway between Collapse and Inbox, on a phone, whose drawer has
  no Collapse, between Pi's mark and Inbox, and above Inbox in the collapsed rail. It leans on `[data-coding-pi-mark]`
  standing first in a row; without it the rings come before the mark.
  The card is Elanor's popover, not Pi's: Pi's keeps every command key from the view under it while it is open, and this
  one opens at a mere hover. So it closes itself at Back.
- **Meter** (`page/meter.tsx`). It takes the provider of the conversation's newest answer (`anthropic`, `opencode-go`,
  `kiro-acp`); before any answer, that of the conversation last shown here with the meter on; for another provider, or
  before any reading, a gauge icon. What is left is hatched.

Both say the same (`page/windows.ts`): the tightest window of now, one that started again since it was read counting as
unused, a single model's aside; amber from 70%, red from 90%.

## Reading

- **A page** (`page/use-readings.ts`) asks the server as a look shows and every minute. Opening the details asks nobody:
  looking starts no program and no request. It shows what it kept (`localStorage`, `page/kept.ts`) at once, and also
  while the server has no figures: that one keeps them in memory alone, and after a restart only a session brings new
  ones. No figure is shown for over a week, as nothing tells that a login is gone.
- **Anthropic and OpenCode Go** are read with Pi's own logins, the ones the chat uses. Only a session's worker gets those
  (`authorize`, the agents' Use tick), never the server, so nobody reads while no session runs. The worker reports the
  figures alone (`worker.ts`), at most every four minutes for all sessions together (`readings.ts`). A page's Refresh
  doesn't reach it. An API key in Pi for Anthropic, or a login for another address, isn't used.
- **Kiro** is asked by the server: `kiro-cli` (found through the login shell), its ACP `_kiro/account/getUsage` from 3.0,
  `/usage` before. At most every four minutes, or 30 s with Refresh.
- **A reading that failed,** a 429 too, is simply due again after four minutes. The last figures stay with the time they
  were read (`at`) and the reason.
- Anthropic gets Claude Code's user agent (`CLAUDE_CLI_UA` in `providers/anthropic.ts`): it reports limit resets only to
  it.

## Spending a reset

A grant is spent with the login it was read with, never another account's. It goes to a running session's worker, the
first one holding that login, once and never retried (`spends.ts`).

## Tests

`npm test`: the readers over made-up answers (`recorded.ts`) and a made-up `kiro-cli` (`fake-kiro.ts`), the age of a
figure and the tightest window, and a session's worker with made-up logins on a real server. `test/rings.test.ts` runs
in a browser, only when asked (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh`). No test asks a
real provider or spends a real reset.
