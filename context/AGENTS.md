# Building context

What it does for people is in `README.md`.

**Why it is here beside Pi Roam's Session Info**, which lists the same parts and more: the owner looks at it and wants it
to stay (decided 2026-12-30). What it gives beyond that pane: one press opens it, the tools are summed up per plugin,
there are bars, and the sizes are scaled to the model's own count.

- **The fill** is the newest priced answer's count (`input + output + cacheRead + cacheWrite`) plus an estimate of what
  came after it (tool results mid-run). Only an answer since the newest compaction counts: the ones kept from before it
  measured the longer context. Neither do they scale the rows. The window is the conversation's chosen model's, as the built-in figure finds
  it.
- **The rows** (`breakdown.ts`) replay the context's system messages in order (sections set and removed, tools added and
  removed), so they are what the next request sends, never a fresh render. Sizes are about 4 characters a token, scaled
  to the model's own count of the first request in context when only system messages and user text preceded it, else raw.
- **Tools:** two or more tools of one extension fold into a row named after it (its code-mode namespace).
- **Who counts.** The page finds the fill itself, in the entries it holds (`fillOf`). It asks
  `vantuh.context.breakdown` on the session's worker (Durable's `Conversation.context` and `agent`, the whole context)
  only while the popover is open, or while those entries can't tell: before the first answer and after a compaction. That
  needs Configure, as the Session Info pane does.
- No system message in context yet answers `null`, and nothing is drawn: normal in a new session, and between a
  compaction and the next message. Pi Roam's own figure stands there then.
- `context.module.css` hides the built-in figure only while this one is in the row. `../footer` places it where that
  figure sat.
