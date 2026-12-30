# Building context

What it does for people is in `README.md`.

**Why it is here beside Pi Roam's Session Info**, which lists the same parts and more: the owner looks at it and wants it
to stay (decided 2026-12-30). What it gives beyond that pane: one press opens it, the tools are summed up per plugin,
and there are bars.

- **It counts nothing itself.** The number under the composer, the count and the cache rate in the popover are Pi's
  (`transcript/figures.tsx`); the rows' texts and sizes are Session Info's (`debug/`). What is left here is adding up,
  grouping (`breakdown.ts`) and short names (`names.ts`). Session Info counts characters on the session's worker and
  divides them by 4 on the page, and so does this.
- **`SessionDebug` is declared once more** in `session-info.ts`, as Pi exports its answers to nobody. It gives
  `conversation` to who has Configure. The answer carries the whole prompt, so it is asked only while the popover is open,
  and at each new entry then.
- **There is no place for plugins in that popover,** so the rows are put into it by a portal. The part in the composer's
  footer draws nothing; it finds the figure beside it and watches its `aria-expanded`. Drawing a figure of our own
  instead, as this plugin did until 2026-12, meant hiding Pi's, counting the context a second time, and no cache rate on
  a phone.
- **After a compaction** the context has only leftovers of the system prompt until the next message sends it anew
  (`prompt.systemEntries` against `context.head`), so there are no rows until then.
- **On a phone** Pi shows the first two parts of the footer and folds the rest into More, also one that draws nothing.
  This one is second by name after `branch`. Behind another it would sit in More, and the popover would be Pi's alone.
- **Tool names** are `<owner>__<plugin>__<kind>__<verb>`. A tool goes by its verb, a group by its plugin, and by more only
  where two rows would read the same.

## What to compare after an update of Pi

| Of Pi's | Where here | Once it changed |
| --- | --- | --- |
| `SessionDebug` in `debug/own.ts`, each member | `session-info.ts` | Pi's popover without rows |
| `ConversationDetail` in `debug/own.ts` | `session-info.ts` | an error in the console, Pi's popover without rows |
| `data-composer-footer`, `data-figure="context"`, its `aria-expanded` and `aria-controls` | `web.tsx` | Pi's popover without rows |
| `data-figure-detail`, the `section`s in it, `data-figure-headline`; `data-align`, `--anchor-width` (Base UI) | `context.module.css` | rows in a narrow popover, in Pi's letters, or not over the middle of the figure |
| `data-composer-figures`, `data-figure-value` | `context.module.css` | a phone shows the meter without its number, as Pi has it |

`test/meter.test.ts` looks at the first three in a browser, and compares the sizes with the Session Info pane.
