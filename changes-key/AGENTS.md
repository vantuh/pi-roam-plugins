# Building changes-key

What it does for people is in `README.md`.

- `pi.vcs` declares no command for its pane, so the command is handled by a side entry of this plugin's own that never
  opens (`opens: "open"`): only its `commands` component is used, mounted in the session view's command scope, where it
  opens pi.vcs's entry by its token (`ChangesPaneToken`).
- Going back is `useBackToChat`, bundled from `../panes-as-tabs/back-to-chat.ts`; that plugin need not be on.
- `escape-back.ts` returns early while any `role="dialog"` is on the page. In a narrow viewport the coding app keeps its
  closed drawer mounted, which is one, so Escape never acts there.
- pi.vcs starts its pane in the Unified layout every time it mounts and has no setting for it, so `split-changes.ts`
  presses the pane's Split item (`data-vcs-layout="split"`) once when it appears in the session's frame.
