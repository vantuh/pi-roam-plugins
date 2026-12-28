# Building unread

What it does for people is in `README.md`.

- A new session has no read mark (`pi.sessions.read-at`), and a session without one is never unread. The plugin gives
  each session that has not answered yet the earliest mark there is, "nothing read so far".
- Pi Roam's docs want the mark written only by what shows a session. This one is earlier than any answer, and the mark
  only rises, so it never hides or takes back what a person has read.
