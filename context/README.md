# Context breakdown

Ported from pi-durable-agent's `context-meter` extension. Replaces the session composer's context figure with one whose
popover shows what the context holds: the model, how full its window is, and each system prompt section and tool with
its size, as a bar relative to the biggest row (a 300-token tool stays visible next to a 40,000-token prompt).

- **The fill** is the newest priced answer's count (`input + output + cacheRead + cacheWrite`) plus an estimate of what
  came after it (tool results mid-run). The window is the conversation's chosen model's, as the built-in figure finds it.
  Meter: warning from 80%, negative from 95%.
- **The rows** replay the context's system messages in order (sections set and removed, tools added and removed), so
  they are what the next request sends, never a fresh render. Sizes are about 4 characters a token, scaled to the
  model's own count of the first request in context when only system messages and user text preceded it (else raw).
- **Tools:** two or more tools of one extension fold into a row named after it (its code-mode namespace); a lone tool
  keeps its own row.
- **Before the first answer** (question sent, system prompt committed) it is an estimate, marked `≈`.
- It reads `vantuh.context.breakdown` on the session's worker (Durable's `Conversation.context` and `agent`) at each new
  entry of the conversation's view and as the popover opens.

## Rules

- Needs Configure on the session (Editor), as the Session Info pane: the rows preview the system prompt, which holds
  the agents' instructions and files read where they work.
- Without it, or before a conversation's first request carries a system prompt, nothing shows and the built-in figure
  stays (`context.module.css` hides the built-in one only while this one is in the row).
- `vantuh.footer` places it where the built-in context figure sat. Turn the plugin off on the Plugins page for the
  built-in figure again.
