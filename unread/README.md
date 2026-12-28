# First answer unread

Write to a new session, go to another one, and the new one says when it has answered: the unread mark in the sidebar.

Pi Roam does this for a session you have already seen an answer in. A new one has no read mark (`pi.sessions.read-at`)
until then, and a session without one is never unread. This plugin gives each session that has not answered yet the
earliest mark there is, "nothing read so far", as pi-durable-agent's sessions start. Everything else stays Pi Roam's:
when a session is unread, how that looks, and marking it read as you open it.

No settings, nothing for agents. Turned off, new sessions behave as Pi Roam's again; the marks already made do no harm.

## Limits

- It works while Pi is open on some page, as it is when you write to a session.
- A session that answered before this plugin saw it stays as it is: old ones don't turn unread.
- Pi Roam's docs want the mark written only by what shows a session. This one is earlier than any answer, and the mark
  only rises, so it never hides or takes back what you have read.
