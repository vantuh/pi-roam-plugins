# Building auto-session-name

What it does for people is in `README.md`.

- **When.** At the end of a run of the main conversation, only while the name still equals the one Pi Roam makes from
  the first message (`firstMessageName`, a copy of the sessions plugin's `nameFrom`).
- **The request** (`worker.ts`). The model of the conversation's agent at that moment, not the newest answer's: an
  answer's `provider` is pi-ai's, which `Models` doesn't know. Its cheapest thinking level (Gemini's unsupported
  `minimal` skipped), 512 output tokens shared with reasoning, no prompt cache, a fresh session id, a 90-second abort,
  its own system prompt and one user message.
- **The transcript** (`title.ts`). 800 characters of each person's text, 300 of an intermediate reply and 600 of the
  newest, 6000 in all with 40% kept for the opening turns; tool calls and results dropped, the middle elided.
- **The rename** happens on the server (`server.ts`, `Namer`, for the session's own worker only) and checks the name
  again, so a rename by hand meanwhile wins.
- No "Generate name" menu item: Pi Roam gives a worker the session's models only inside a run's hooks and tools.
