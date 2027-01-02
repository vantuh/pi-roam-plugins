// The plugin's texts people read: refusals from the server, and the footer's badge and menu.

import { branchPlugin } from "./plugin.ts";

export const messages = branchPlugin.messages({
	en: {
		notPresent: "You aren't in this session.",
		noUse: "You may not use this machine.",
		unreachable: "The machine can't be reached now.",
		noFolder: "This folder isn't there.",
		noRepository: "This folder isn't in a git repository.",
		badName: (name: string) => `“${name}” isn't a valid branch name.`,
		noBranch: (name: string) => `There is no local branch “${name}”.`,
		failed: (words: string) => `git failed: ${words}`,
		detached: "detached",
		away: "offline",
		badgeTitle: (branch: string) => `Branch: ${branch}. Switch or create a branch`,
		search: "Find or create a branch",
		branches: "Branches",
		noneFound: "No branch matches",
		create: (name: string) => `Create branch “${name}”`,
		inWorktree: (folder: string) => `in ${folder}`,
		loading: "Loading branches…",
		moved: (path: string, branch: string) => `Worktree changed to ${path} (branch ${branch}).`,
	},
});
