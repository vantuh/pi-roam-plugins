# Context breakdown

The context is a budget, and some of it is spent before you say a word. Press the context figure under the composer to
see on what: below Pi's own count of how full the window is, this plugin adds how much each part of the system prompt,
each tool and the conversation itself take. A narrow composer, as on a phone, shows the figure's meter alone; press that,
the numbers are in the popover.

- **System prompt:** each section.
- **Tools:** several tools of one plugin share a row; press it to see them. Names are short, `submit` instead of
  `vantuh__team__team__submit`; hover one for all of it.
- **Messages:** what was said to the agent, its answers (with its thinking and what it called), and what its tools gave
  back; press the last to see which tool takes the most.
- The bars are relative to the biggest row of a group, so a small tool stays visible beside a huge one.
- **Open Session Info** goes on to Pi's own pane, where the figures come from.

It is a good way to find a plugin or an instruction file that costs more than it gives.

## Limits

- The sizes are estimates, about 4 characters a token, as Session Info makes them. The count at the top is Pi's, from
  the model, so the rows don't add up to it. An image counts as 1,200 tokens here and as nothing in Session Info.
- Pi's popover stands there without these rows before the first message, after a compaction until the next message, when
  Pi's Session info plugin is off, and for who isn't an Editor in the session: the rows show what the agents are told.
  Without a connection, as in the first seconds after a phone wakes, they may be missing until it is back.
