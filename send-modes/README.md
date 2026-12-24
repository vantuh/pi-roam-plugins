# Send modes

Ported from pi-durable-agent's composer. While the conversation's agent works, Send grows into a split button that names
how the message goes, with a menu to pick:

- **Steer** (the default): read after the current step.
- **Queue**: read when this run ends (a follow-up).
- **Interrupt**: stop the run now, then send. Back to Steer once sent, and when the run ends.

Enter in the field sends as the mode says; Alt+Enter still queues. Idle, Send is the built-in one. Stop (with the field
empty) stays, before the split button. The pick lasts while the composer shows.

## How it runs

The transcript has no hook for its Send, so this is a `controls` composer part that stands in for it while the
conversation is busy (its view's `pi.live.run`). Its stylesheet hides the built-in Send meanwhile. Steer is the
composer's own submit; Queue presses the person's Queue key on the field for them; Interrupt calls the conversation's
Stop (`AgentConversation.abort`), then submits. Like the built-in Stop, it puts the queued messages back into the
draft. The Send key is taken in the panel's capture phase, before the composer's handler. Turn it off on the Plugins
page.
