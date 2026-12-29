// Where the plugin keeps a repository's worktrees: outside the repository, so that no tool of the project finds them.

import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

/** The folder for repository `common`, the git folder its worktrees share. */
export function rootOf(common: string): string {
	const name = basename(common) === ".git" ? basename(dirname(common)) : basename(common);
	const hash = createHash("sha256").update(common).digest("hex").slice(0, 8);
	const data = process.env.TEAM_WORKTREES ?? join(homedir(), ".local", "share", "pi-team");
	return join(data, `${name}-${hash}`);
}

/** The lander's own worktree. */
export const integrationIn = (root: string) => join(root, "landing");

/** `text` as a part of a branch's name; empty when nothing of it can be one. */
export const slugOf = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40)
		.replace(/-+$/, "");

/** A feature's branch by the project's `pattern`. */
export const featureBranch = (pattern: string, name: string) =>
	pattern.replace("{name}", name.trim().replace(/\s+/g, "-"));
