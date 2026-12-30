# Context breakdown

The context is a budget, and some of it is spent before you say a word. Press the context figure under the composer to
see on what: how full the model's window is, and how much each part of the system prompt and each tool takes.

- The bars are relative to the biggest row, so a small tool stays visible beside a huge prompt. Several tools of one
  plugin share a row.
- The meter turns to a warning from 80% and red from 95%.
- Before the first answer, and after a compaction until the next one, the numbers are an estimate, marked `≈`.

It is a good way to find a plugin or an instruction file that costs more than it gives.

## Limits

- The rows list the system prompt and the tools only. Messages, answers and tool results are in the total, so in a long
  session the rows add up to much less than it.
- Row sizes are scaled estimates; the total comes from the model.
- It needs Editor in the session, since the rows show what the agents are told. Without it, and in a
  new session before the first message, Pi's own figure stays.
- On a phone Pi shows the cache hit rate inside its own context figure, which this one replaces, so you don't see it
  there.
