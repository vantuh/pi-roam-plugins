# Building send-modes

What it does for people is in `README.md`.

- The transcript has no hook for its Send, so this is a `controls` composer part that stands in for it while the
  conversation is busy (its view's `pi.live.run`). Its stylesheet hides the built-in Send meanwhile, and with it Send's
  own menu ("Send to Pi" / "Send to people").
- Steer is the composer's own submit. Queue presses the person's Queue key on the field for them. Interrupt calls the
  conversation's Stop (`AgentConversation.abort`), then submits.
- Until the Stop answers, the message stays in the field, not in our hands: an Apply, a page load or a failure then
  loses nothing. The composer only sends its whole field, so what was written since is taken out for the submit and put
  back after it (`partsOf`). One left and opened again meanwhile has a new composer, which then goes on (`waiting`): the old
  one holds the field as it was. The test holds the Stop back in the page's WebSocket: its call frames are Chord's insides.
- The Send key is taken in the panel's capture phase, before the composer's handler.
- `../dictation` presses the first button in `[data-vantuh-send-modes]` to send a dictation as picked.
- The pick lasts while the composer shows, Queue over several runs. Only Interrupt goes back to Steer by itself: once sent,
  or when the run ends.
