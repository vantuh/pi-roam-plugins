# Building finished

What it does for people is in `README.md`.

- A page hold follows the Selection of sessions whose agent works (`WorkingSessions`, `attention("working")`, anywhere
  in Pi). A session that leaves it and stays out for three seconds finished: a parent's report arrives a moment after
  its subagents end.
- It failed if it is then in the Selection of failed sessions (`FailedSessions`), the mark the rail shows. A stopped run
  is no failure there.
- Both Selections are read a first page only.
- `test/toast.test.ts` runs in a browser, only when asked (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`).
