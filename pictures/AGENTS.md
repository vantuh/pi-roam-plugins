# Building pictures

What it does for people is in `README.md`.

- **The way of a picture.** `Follow` (`web.tsx`) takes the conversation's view in, `seen.ts` finds an answer's pictures in
  it, `bytes.ts` reads one while something shows it (`AgentConversation`'s `image`, with the reader's own right). The page
  gets only where a picture is and its size, so the row has its place before any bytes come.
- **What belongs to an answer** is what tools showed since the message that set it to work, or the answer before it. A message
  that came in the middle of the work ends nothing: it is written by the task of the answer before it (`byTaskId`). One to
  an idle agent is written by no task, or, a subagent's report, by another. So a turn that was stopped, which may leave no mark of its own, doesn't reach into the next. A fork's entries begin with those of the
  conversation it was made from: they don't count.
- **An answer is found by its time,** the only thing `AnswerFoot` says of it that its entry has too.
- **The page holds the newest 50 to 100 entries,** and long turns have more. The rest is asked for by pages of 100 once the
  answer comes within three screens; until then the row shows what is there. What comes of it is a row 64 to 132px high
  that wasn't there, so above the reader it waits for the list's rest (`useAtRest`, `../projects/at-rest.ts`). The pages a person scrolls to are loaded by the
  transcript for itself, so older ones cross twice: its model can't be reached from here.
- **`Transcript` is drawn around too,** only to know the session and the conversation, and to have one viewer that stays
  when the list lets go of a row.
- **What isn't shown isn't read:** each small picture watches for itself whether it is near, so the ones a narrow row
  leaves out are never read. The viewer reads the picture in sight and its two neighbours.
- **The row is chosen:** Vantuh picked equal height with the pictures' own proportions over equal squares and one frame
  around all. A tall picture is cut from its foot to 44px width, a lone one stands larger.
- **The row is no size container.** It was one, to show fewer pictures where it is narrow, and Safari 27 lost the reader's
  place with it: as Pi Roam drew ten older rows above, the chat jumped up by all of their height, 4,500 to 18,000px,
  nearly each time somebody began to scroll up. Measured on iOS 27.2; with the container alone taken away it was gone. Why
  Safari does so isn't known, and a container elsewhere in a row didn't do it in one try, nor did this one in every chat.
  The chat's own width is asked now.
- `scrollMargin` lets pictures load a screen ahead. A Safari that doesn't know it reads them as they come into sight.
- **Entry ids have holes** (tasks take from the same count), so a page merged into Durable's transcript begins at a real
  entry's id. A made-up one opens a gap that never closes.

## What it leans on in Pi Roam

- `data-scroll-anchor="entry:<id>"` on a row of the transcript, to find an answer the page holds no entries of, as when a
  hit of the search opens it. Gone, only such an answer stands without its row.
- The entries' kinds (`pi.assistant`, `pi.tool-result`, `pi.compaction`, `pi.reset`) and their shape, `byTaskId` too. Changed, rows are
  missing, or show another turn's pictures too.
- `test/page.test.ts` looks at both in a browser: run it after an update of Pi Roam (its head says how).

`read-aloud` draws around `AnswerFoot` as well: see `../projects/wrap.tsx`. A plugin of others that replaces `AnswerFoot`
or `Transcript` hides ours.
