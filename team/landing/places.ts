// Where the plugin keeps a repository's worktrees, and how branches are named. The worktrees stand outside the
// repository, so that no tool of the project comes across them.

import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

/**
 * The folder for all worktrees of a repository. Part of its name is made from the path of the repository's git folder,
 * as two repositories can have the same name.
 */
export function worktreesFolderOf(gitFolder: string): string {
	const name = basename(gitFolder) === ".git" ? basename(dirname(gitFolder)) : basename(gitFolder);
	const hash = createHash("sha256").update(gitFolder).digest("hex").slice(0, 8);
	const dataFolder = process.env.TEAM_WORKTREES ?? join(homedir(), ".local", "share", "pi-team");
	return join(dataFolder, `${name}-${hash}`);
}

/** The lander's own worktree in that folder. All tasks take turns in it. */
export const landerWorktreeIn = (worktreesFolder: string) => join(worktreesFolder, "landing");

/**
 * A title as part of a branch's name: small letters, digits and hyphens. An empty text when nothing is left of it, as
 * with a title in Cyrillic.
 */
export const slugOf = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40)
		.replace(/-+$/, "");

/** The branch of a feature, by the project's pattern such as `feature/{name}`. */
export const featureBranchName = (pattern: string, name: string) =>
	pattern.replace("{name}", name.trim().replace(/\s+/g, "-"));
