# Building limits

What it does for people is in `README.md`. A token never goes to the page: keep it so.

## The two looks

The person's preference `vantuh.limits.look` (`rail` by default, `composer`). The look not picked reads nothing.

- **Rings** (`rings.tsx`). The rail's foot has no slot: a rail section that draws nothing in place portals them into
  `[data-coding-rail-foot]`, and CSS `order` places them: between Collapse and Inbox, above Inbox in the collapsed rail.
- **Meter** (`web.tsx`). It takes the provider of the conversation's newest answer (`anthropic`, `opencode-go`,
  `kiro-acp`); before any answer, that of the conversation last shown here with the meter on; for another provider, or
  before any reading, a gauge icon. What is left is hatched, warning above 70%, negative above 90%.

## Reading

- The page shows its last reading at once (kept in `localStorage`, `kept.ts`), reads again as it shows, every five
  minutes and as the details open.
- **Anthropic, with Pi Roam's own login**, the one the chat uses. Only a session's worker gets it (`authorize`, the
  agents' Use tick), so while a session runs it reads the windows and reports the figures alone (`worker.ts`), at most
  every four minutes for all sessions together (`pi-login.ts`). A page's Refresh doesn't reach it, and a failed read, a
  429 too, is simply due again after four minutes. With no report for ten minutes, `pi`'s sign-in is read instead; when
  that fails too, the last figures stay, with their age.
- **On the server:** OpenCode Go, and Anthropic's fallback. `pi`'s sign-ins, `~/.pi/agent/auth.json`
  (`$PI_CODING_AGENT_DIR`). pi-ai resolves them with the provider Pi Roam's providers plugin loads, so an expired OAuth
  token is refreshed as `pi` does and written back under `pi`'s own lock (`pi-auth.ts`). A reading is kept four minutes,
  a fresh read under 30 s old is skipped, and a provider answering 429 is left alone five minutes.
- **Kiro:** `kiro-cli` (found through the login shell), its ACP `_kiro/account/getUsage` from 3.0, `/usage` before. Its
  credits count as the `session` window.
- `readers.ts` sends Claude Code's user agent to Anthropic (`CLAUDE_CLI_UA`): it reports limit resets only to it.

## Spending a reset

A grant is spent with the login it was read with, never another account's. One read with Pi Roam's login goes to a
running session's worker, the first one holding that login, once and never retried (`spends.ts`). One read with `pi`'s
sign-in is spent by the server itself.

## Tests

`npm test`; `test/rings.test.ts` runs in a browser, only when asked (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium>`),
over made-up figures. No test spends a real reset.
