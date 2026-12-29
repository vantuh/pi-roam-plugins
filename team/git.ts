// What the team does with git: worktrees and branches for tasks, features from a base, a task as one commit on its target.
// Moving the target is `fastForward` of Ultimate (MIT, https://github.com/HazAT/ultimate).

import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { git, tryGit } from "./run.ts";

export const refOf = (branch: string) => `refs/heads/${branch}`;

/** The commit `name` stands for; empty when there is none. */
export async function commitOf(cwd: string, name: string): Promise<string> {
	return (await tryGit(cwd, ["rev-parse", "--verify", "--quiet", `${name}^{commit}`])).out;
}

/** The commit branch `branch` is at. */
export async function tipOf(cwd: string, branch: string): Promise<string> {
	const tip = await commitOf(cwd, refOf(branch));
	if (tip === "") throw new Error(`there is no branch ${branch} in ${cwd}`);
	return tip;
}

/** The git folder all worktrees of the repository `folder` share; empty when it is none. */
export async function commonOf(folder: string): Promise<string> {
	if (!existsSync(folder)) return "";
	return (await tryGit(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).out;
}

export const isBranchName = async (cwd: string, name: string) =>
	(await tryGit(cwd, ["check-ref-format", refOf(name)])).code === 0;

export async function addWorktree(
	repository: string,
	{ path, commit, branch }: { path: string; commit: string; branch?: string },
	signal?: AbortSignal,
): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const on = branch === undefined ? ["--detach"] : ["--no-track", "-B", branch];
	await git(repository, ["worktree", "add", "--quiet", ...on, path, commit], signal);
}

/** Removes a worktree of the plugin's, whatever state a crash left it in. */
export async function removeWorktree(repository: string, path: string): Promise<void> {
	if (existsSync(repository)) await tryGit(repository, ["worktree", "remove", "--force", "--force", path]);
	await rm(path, { recursive: true, force: true });
}

export async function dropRef(repository: string, ref: string): Promise<void> {
	await tryGit(repository, ["update-ref", "-d", ref]);
}

/** How long a fetch may take, in ms: a remote that never answers would hold up every new feature. */
const FETCH = 2 * 60_000;

/**
 * Makes feature branch `branch` where there is none yet: from `base` as `remote` has it now, or as it is here where the
 * repository has no such remote.
 */
export async function ensureFeature(
	repository: string,
	{ branch, base, remote }: { branch: string; base: string; remote: string },
	signal?: AbortSignal,
): Promise<void> {
	if ((await commitOf(repository, refOf(branch))) !== "") return;
	if (!(await isBranchName(repository, branch))) throw new Error(`${branch} is no branch name git takes`);
	const remotes = (await git(repository, ["remote"])).split("\n");
	let from = refOf(base);
	if (remote !== "" && remotes.includes(remote)) {
		from = `refs/remotes/${remote}/${base}`;
		const limit = AbortSignal.timeout(FETCH);
		const either = signal === undefined ? limit : AbortSignal.any([signal, limit]);
		await git(repository, ["fetch", "--quiet", "--no-tags", remote, `+${refOf(base)}:${from}`], either);
	}
	const commit = await commitOf(repository, from);
	if (commit === "") throw new Error(`there is no branch ${base} to start ${branch} from`);
	await git(repository, ["branch", "--no-track", branch, commit]);
}

/** Files that are no code: a change of these alone needs no review. */
const NO_CODE = ["md", "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "pdf"];
const CODE_ONLY = [".", ...NO_CODE.map((ending) => `:(exclude,icase)*.${ending}`), ":(exclude,glob)**/LICENSE"];
const DIFF = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames"];

export type ChangedFile = { readonly path: string; readonly added: number; readonly removed: number };

/** What `commit` changes since it left `target`. */
export async function changesOf(cwd: string, commit: string, target: string) {
	const base = await git(cwd, ["merge-base", commit, refOf(target)]);
	const listed = await git(cwd, [...DIFF, "--numstat", "-z", base, commit]);
	const files = listed
		.split("\0")
		.filter((entry) => entry !== "")
		.map((entry): ChangedFile => {
			const [added = "", removed = "", ...path] = entry.split("\t");
			return { path: path.join("\t"), added: Number(added) || 0, removed: Number(removed) || 0 };
		});
	return { base, files };
}

/**
 * Names the code `commit` changes since it left `target`; empty when it changes none. Merging the target in keeps the name,
 * unless lines close to the change are others then.
 */
export async function codeOf(cwd: string, commit: string, target: string): Promise<string> {
	const base = await git(cwd, ["merge-base", commit, refOf(target)]);
	const diff = await git(cwd, [...DIFF, "--binary", "--full-index", base, commit, "--", ...CODE_ONLY]);
	if (diff === "") return "";
	const [id = ""] = (await git(cwd, ["patch-id", "--verbatim"], undefined, `${diff}\n`)).split(" ");
	// Never taken for a change without code.
	if (id === "") throw new Error(`git can't name what ${commit.slice(0, 10)} changes`);
	return id;
}

/** Puts worktree `cwd` on `commit`, with nothing of an earlier merge but ignored files (installed packages). */
export async function resetTo(cwd: string, commit: string, signal?: AbortSignal): Promise<void> {
	await git(cwd, ["reset", "--quiet", "--hard"], signal);
	await git(cwd, ["checkout", "--quiet", "--force", "--detach", commit], signal);
	await git(cwd, ["clean", "--quiet", "-ffd"], signal);
}

/** Everything `commit` changes as one commit in worktree `cwd`; the files in conflict instead, where there are any. */
export async function squash(
	cwd: string,
	commit: string,
	message: string,
	signal?: AbortSignal,
): Promise<{ readonly commit: string } | { readonly conflicts: readonly string[] }> {
	const { code, out, err } = await tryGit(cwd, ["merge", "--quiet", "--ff", "--squash", commit], signal);
	if (code !== 0) {
		const files = await git(cwd, ["diff", "--name-only", "--diff-filter=U"], signal);
		await git(cwd, ["reset", "--quiet", "--hard"], signal);
		if (files === "") throw new Error(`merging ${commit.slice(0, 7)} failed: ${err || out}`);
		return { conflicts: files.split("\n") };
	}
	if ((await tryGit(cwd, ["diff", "--cached", "--quiet"], signal)).code === 0) return { conflicts: [] };
	await git(cwd, ["commit", "--quiet", "--cleanup=whitespace", "-m", message], signal);
	return { commit: await commitOf(cwd, "HEAD") };
}

/** The worktree branch `branch` is checked out in, if any. */
async function checkoutOf(repository: string, branch: string): Promise<string | undefined> {
	const listed = await git(repository, ["worktree", "list", "--porcelain", "-z"]);
	return listed
		.split("\0\0")
		.map((entry) => entry.split("\0"))
		.find((lines) => lines.includes(`branch ${refOf(branch)}`))
		?.find((line) => line.startsWith("worktree "))
		?.slice("worktree ".length);
}

/**
 * Moves `target` forward to `commit`, the HEAD of worktree `integration`; answers why not, empty when it did. Where the
 * target is checked out git moves the files too, refusing first when a change there would be overwritten. Nothing ends it
 * half way: that could leave a checkout half updated.
 */
export async function fastForward(
	repository: string,
	{ integration, commit, target }: { integration: string; commit: string; target: string },
): Promise<string> {
	for (let tries = 1; ; tries++) {
		const checkout = await checkoutOf(repository, target);
		const { code, out, err } =
			checkout === undefined
				? await tryGit(integration, [
						"fetch",
						"--quiet",
						"--no-tags",
						"--no-write-fetch-head",
						".",
						`HEAD:${refOf(target)}`,
					])
				: await tryGit(checkout, [
						"merge",
						"--quiet",
						"--ff-only",
						"--no-autostash",
						"--no-overwrite-ignore",
						commit,
					]);
		if (code === 0) return "";
		const said = err || out;
		// Another git holds the checkout or the branch for a moment.
		if (!/\.lock'?: File exists/.test(said) || tries >= 10) return said;
		await sleep(500);
	}
}

/** Why the work in worktree `cwd` isn't all committed; empty when it is. */
export const uncommitted = (cwd: string) => git(cwd, ["status", "--porcelain"]);

/** The branch worktree `cwd` is on; `HEAD` when it is on none. */
export const branchAt = (cwd: string) => git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);

/** Whether `commit` is in `tip`. */
export const isIn = async (cwd: string, commit: string, tip: string) =>
	(await tryGit(cwd, ["merge-base", "--is-ancestor", commit, tip])).code === 0;

/** The ref features start from and go back to: the base as `remote` had it last, or as it is here. */
export async function baseRef(repository: string, base: string, remote: string): Promise<string> {
	const there = `refs/remotes/${remote}/${base}`;
	return (await commitOf(repository, there)) === "" ? refOf(base) : there;
}

/** The subjects of the commits that `commit` has and `ref` hasn't, the newest first. */
export async function aheadOf(repository: string, commit: string, ref: string): Promise<readonly string[]> {
	const listed = await git(repository, ["log", "--format=%s", `${ref}..${commit}`, "--"]);
	return listed.split("\n").filter((line) => line !== "");
}
