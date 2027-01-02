# Git branch

Which branch is this agent working on? The answer stands under the composer, and a press switches it. No terminal and no
asking the agent.

## Use

- **See it.** The branch of the conversation's folder, `detached` for a detached HEAD, `offline` while its machine can't
  be reached, nothing outside a git repository. It follows the agent too: when it switches the branch, the badge
  changes. What you switch in a terminal shows when you come back to Pi or open the menu.
- **Switch.** Press the badge and search. If git refuses, because local changes are in the way for example, the menu
  says what git said.
- **Go to another worktree.** A branch that another worktree has is marked with that folder's name. Choosing it moves
  the conversation there; nothing is switched.
- **Create.** Type a name no branch has and choose `Create branch "<name>"`. It starts at the current commit and keeps
  your uncommitted changes.

It works where the conversation works, on an SSH machine too.

## Limits

- Local branches only, and a new branch is not a new worktree.
- Nothing stops you from switching while the agent works: its files change under it.
