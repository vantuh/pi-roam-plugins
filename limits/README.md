# Usage limits

Ported from pi-durable-agent's `usage-limits` extension. Shows the providers' limits in one of two looks, picked in
Your settings (Usage limits, **Where they show**; a person's own preference, `vantuh.limits.look`). Owners only.

- **Sidebar rings** (the default): a ring per provider at the foot of the coding rail, between Collapse and Inbox: its
  tightest window's share (a single model's window, `7 days Opus`, aside), amber from 70%, red from 90%; hovering one
  shows a card with every window and when it resets, and **Limit resets: N**, a link opening the sheet of the grants. The rail's foot has no slot: a rail section that draws nothing in
  place portals the rings into `[data-coding-rail-foot]` and CSS `order` places them. Look and mount copied from
  Mayhopar's [i-need-to-pi](https://github.com/Mayhopar/i-need-to-pi) `limits` plugin.
- **Composer meter**: the five-hour limit of a conversation's provider as a meter at the end of the session composer's
  footer, after the figures (`5h ▬ 13%`, what is left hatched, warning above 70%, negative above 90%), and every provider's windows in a
  popover above it.

The look not picked reads nothing. For the composer meter:

- **Which provider.** The one that wrote the conversation's newest answer (`anthropic`, `opencode-go`, `kiro-acp`);
  before any answer, the newest answer's provider of any conversation (kept in the page's `localStorage`); for another
  provider, or before any reading at all, a gauge icon opens the popover.
- **Popover.** Every signed-in provider's windows with their share and when they reset; the current provider framed.
  Refresh reads again. Under Anthropic, **Limit resets: N** is a link opening a sheet of the grants, unused first, each
  with **Use**, which asks again (a spend can't be undone).
- **Refresh.** The page shows its last reading (kept in `localStorage`) at once, reads again as the meter shows, and
  every five minutes and when the popover opens; the server keeps a reading four minutes
  and skips a fresh read under 30 s old. A provider answering 429 is left alone five minutes and keeps its last reading.

## Where the tokens come from

A token never goes to the page.

- **Anthropic:** Pi Roam's own login, the one the chat uses. Only a session's worker gets it (`authorize`, the agents'
  Use tick), so while a session runs it reads the windows, at most every four minutes for all sessions together, and
  reports the figures alone (`worker.ts`). With none for ten minutes, pi's sign-in on this machine is read instead
  (below); when that fails too, the last figures stay, with their age. A limit reset is
  spent with the login its grant was read with, on a running session's worker: the first one holding that login takes
  it, once (`spends.ts`); with none, nothing is spent and the page says so.
- **OpenCode Go, and Anthropic's fallback:** pi's sign-ins, `~/.pi/agent/auth.json` (`$PI_CODING_AGENT_DIR`). pi-ai
  resolves them with the provider Pi Roam's providers plugin loads, so an expired OAuth token is refreshed as pi does
  and written back under pi's own lock (`pi-auth.ts`).
- **Kiro:** `kiro-cli` (found through the login shell), its ACP `_kiro/account/getUsage` from 3.0, `/usage` before.

The usage endpoints are undocumented: a change there shows as an error row.
