# Building no-share

What it does for people is in `README.md`.

- The chip's token `SessionHere` is replaced (`../projects/wrap.tsx`: should ours throw, Pi's chip shows) with one that
  draws nothing, so the dock's line and the room the transcript
  kept for it go by the coding app's own rules. The line stays for the subagents' bar and for `SessionElevations`.
- The rest has no token to replace: the stylesheet hides it by the `data-` marks Pi Roam sets. The commands are matched
  by their title (`data-command-row="Share…"`), which Pi Roam translates, and go with the element around that row, where
  their **⋯** stands.
