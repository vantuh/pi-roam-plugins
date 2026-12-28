# Building context

What it does for people is in `README.md`.

- **The fill** is the newest priced answer's count (`input + output + cacheRead + cacheWrite`) plus an estimate of what
  came after it (tool results mid-run). The window is the conversation's chosen model's, as the built-in figure finds
  it.
- **The rows** (`breakdown.ts`) replay the context's system messages in order (sections set and removed, tools added and
  removed), so they are what the next request sends, never a fresh render. Sizes are about 4 characters a token, scaled
  to the model's own count of the first request in context when only system messages and user text preceded it, else raw.
- **Tools:** two or more tools of one extension fold into a row named after it (its code-mode namespace).
- It reads `vantuh.context.breakdown` on the session's worker (Durable's `Conversation.context` and `agent`) at each new
  entry of the conversation's view and as the popover opens. That needs Configure, as the Session Info pane does.
- No system message in context yet answers `null`, and nothing is drawn: normal in a new session.
- `context.module.css` hides the built-in figure only while this one is in the row. `../footer` places it where that
  figure sat.
