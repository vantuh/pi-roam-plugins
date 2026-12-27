# Finished runs

Ported from pi-durable-agent's `finished` extension. Tells you in the browser that a session's run has ended.

- **Chime.** Two falling notes when a session stops working, the one on screen too. Browsers play sound only after the
  page has had a click or a key press.
- **Toast.** For a session that isn't on screen (or when the tab is hidden): a check, its name and "Finished", or a red
  mark and "Stopped with an error" when the run failed, at the page's top right (as pi-durable-agent's session alerts)
  for eight seconds. A press anywhere on it opens the session;
  × dismisses it.

A page hold follows the Selection of sessions whose agent works (`WorkingSessions`, `attention("working")`, anywhere in
Pi). A session that leaves it and stays out for three seconds finished: a parent's report arrives a moment after its
subagents end, and one working again within that time did not finish. It failed if it is then in the Selection of failed
sessions (`FailedSessions`), the mark the rail shows.

## Limits

- Only an open page hears it: a closed tab makes no sound.
- The list's first page only: dozens of sessions working at once may leave some unheard.
