# Building finished

What it does for people is in `README.md`.

- `run-ends.ts` alone decides whether a run ended, and how; the server of [push](../push/) uses it too, so that a page
  and a phone never disagree. It reads the summary Pi's sessions plugin keeps on each row: `busy`, how many of the
  session's agents work, and `run`, how its main conversation's last run stands (`idle`, `failed`, `stopped`). Should
  Pi rename them, no run ends any longer: neither sound nor push.
- It waits three seconds, as a parent's report arrives a moment after its subagents end.
- One window chimes: the first with sound takes a lock of the browser (Web Locks) named after the session and keeps it
  for less than those three seconds, so the session's next end isn't missed.
- The Selection is read a first page only, fifty rows. Those at work come first, so what ends was on it.
- `test/run-ends.test.ts` has the rules.
- `test/toast.test.ts` runs in a browser, only when asked (`PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`).
