# Send modes

You think of something while the agent works. Should it hear that now, later, or drop everything? Send asks you instead
of guessing: while a run goes on it has a menu with three ways.

- **Steer** (the default): the agent reads it after its current step.
- **Queue**: it reads it when this run ends.
- **Interrupt**: the run stops now, then the message goes. Next time Send is on Steer again.

A run can take a moment to stop. Until then the button says **Stopping…** and nothing else is sent; what you write
meanwhile stays in the field for the next message. If the run can't be stopped, nothing is sent and a line beside the
button says so.

Enter sends the way the button says; Alt+Enter always queues. When nothing runs, Send is Pi's own button. To stop
without a message, leave the field empty and press Stop, as always.

## Limits

- Interrupt puts messages still in the queue back into the field, as Pi's own Stop does.
- A message you change while the run stops isn't sent: a line says so, and you send it yourself. If you add to it and
  leave the session before the run has stopped, all of it waits in the field.
- In a shared session with chat mode on, all three go to the people in it, not to the agent, and Interrupt stops the run
  first.
