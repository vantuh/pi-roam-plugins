# Tokens per second

Ported from pi-durable-agent's `tokens-per-second` extension. Shows the output speed of the conversation's newest answer
at the start of the session composer's footer: `42 tok/s`. Its title gives the exact rate.

- Output tokens of the newest assistant message divided by its `durationMs`, the time from the request's start to its
  last token. Under 10 tok/s it shows one decimal.
- Only the newest answer counts; one shorter than 250 ms or with fewer than 20 output tokens shows nothing (the wait for
  the first token is included and can't be told apart).
- It reads the conversation's view the transcript already holds: no worker hook, no tool, no setting. Turn it off on
  the Plugins page.
