# Building speed

What it does for people is in `README.md`.

- The rate is the newest assistant message's output tokens divided by its `durationMs`: from the request's start to its
  last token. The first token's wait can't be told apart, hence the lower bounds (250 ms, 20 tokens).
- It reads the conversation's view the transcript already holds: no worker hook, no tool, no setting.
- It stands at the start of the composer's footer; `../footer` moves it to the middle.
