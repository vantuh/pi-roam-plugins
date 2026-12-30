# Building auto-session-name

What it does for people is in `README.md`.

- **When.** At the end of a run of the main conversation, only while the name still equals the one Pi Roam makes from
  the first message (`firstMessageName`, a copy of the sessions plugin's `nameFrom`).
- **The request** (`worker.ts`). The model of the conversation's agent at that moment, not the newest answer's: an
  answer's `provider` is pi-ai's, which `Models` doesn't know. Its cheapest thinking level (Gemini's unsupported
  `minimal` skipped), 512 output tokens shared with reasoning, no prompt cache, a fresh session id, a 90-second abort,
  its own system prompt and one user message.
- **What it reads** (`conversation.ts`). After every run the first page of the chat, for the stand-in name, and nothing
  more once that isn't the session's name. For a title also the last answer; the turns between don't make a better one
  (compared on made-up chats with the extract of the whole that was here before).
- **The rename** is the worker's, as its agents: Pi Roam's own `rename` tool does the same. It compares the name again
  right before, so a rename by hand while the title was written wins.
- No "Generate name" menu item: Pi Roam gives a worker the session's models only inside a run's hooks and tools.
