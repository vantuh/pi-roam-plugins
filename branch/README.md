# Git branch

Ported from pi-durable-agent's `git-branch` extension. Shows the git branch where a conversation works as a badge at the
start of the session composer's footer, and switches or creates branches from a searchable
menu.

- **Badge.** The branch of the conversation's folder (`detached` for a detached HEAD); nothing outside a git repository.
  It asks again whenever an entry is committed, so a switch the agent makes itself shows.
- **Switching.** A local branch no other worktree has is switched to with `git switch` in the conversation's folder;
  git's own refusal (local changes in the way) shows in the menu.
- **Another worktree's branch** is marked with that worktree's folder name. Choosing it moves the conversation there
  (Configure's `moveLocation`, as the folder picker does); nothing is switched.
- **Creating.** While the search names no existing branch (git names are case-sensitive), the menu offers
  `Create branch "<query>"`: `git switch -c <name>` at the current commit, uncommitted changes kept. The name is checked
  with `git check-ref-format --branch` first; a name starting with `-` never reaches git.

`Branches { session }` (`contract.ts`) serves it on the server for a person or agent present in the session, with Use
on the machine (Work for an agent). Git runs on the conversation's machine through its connection, as the Changes pane
does, so a session on an SSH host works too.

## Limits

- Local branches only. A created branch starts at HEAD; it is not a new worktree.
- Nothing stops a switch while the agent works: its files change under it.
