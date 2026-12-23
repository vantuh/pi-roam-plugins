# Session names

Ported from pi-durable-agent's `auto-session-name` extension. Names a session from what it was about once a run of its
main conversation ends, instead of keeping its first message as the name.

- **When.** Only while the session still has the name Pi Roam gave it from its first message (that is Pi Roam's "no
  name yet"). A name set by hand, or one this plugin set, differs from it and is never replaced, so it happens once
  per session. A failed call changes nothing; the next run's end tries again.
- **The request.** The run's own model (its newest answer's) at the cheapest thinking level it supports (Gemini's
  unsupported `minimal` skipped), 512 output tokens shared with reasoning, no prompt cache, a fresh session id, a
  90-second abort, its own system prompt and one user message.
- **The transcript** (`title.ts`): 800 characters of each person's said text, 300 of an intermediate reply and 600 of
  the newest, 6000 in all with 40% kept for the opening turns; tool calls and results dropped, the middle elided.
- **The rename** happens on the server (`server.ts`, `Namer`, for the session's own worker only) and only while the name
  is still the one the first message gave, so a rename by hand during generation wins.

Turning the plugin off on the Plugins page is the off switch.

## Limits

- No "Generate name" menu item yet: Pi Roam gives a worker the session's models only inside a run's hooks and tools.
- The title request's spend isn't added to the session's usage.
- A session whose first message had no text (an image only) keeps its stand-in name and is never named.
