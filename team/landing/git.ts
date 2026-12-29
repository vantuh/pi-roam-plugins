// The single steps in git: worktrees and branches for tasks, a feature's branch, a task as one commit, moving the
// target. A worktree is a second checkout of the same repository in a folder of its own; all of them share the commits
// and branches.
// `fastForward` is from Ultimate (MIT, https://github.com/HazAT/ultimate).

import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { git, tryGit } from "./run.ts";

/** The full name of a branch. The short one could also mean a tag or something else of that name. */
export const branchRef = (branch: string) => `refs/heads/${branch}`;

/** The commit that `name` (a branch, a ref, a short id) stands for; an empty text when there is none. */
export async function commitOf(cwd: string, name: string): Promise<string> {
	return (await tryGit(cwd, ["rev-parse", "--verify", "--quiet", `${name}^{commit}`])).out;
}

/** The newest commit of a branch; an error when there is no such branch. */
export async function tipOf(cwd: string, branch: string): Promise<string> {
	const tip = await commitOf(cwd, branchRef(branch));
	if (tip === "") throw new Error(`there is no branch ${branch} in ${cwd}`);
	return tip;
}

/**
 * The folder in which git keeps the commits and branches of a repository, mostly its `.git`. All worktrees of a
 * repository share it, so it tells whether two folders belong to the same one. An empty text when `folder` is no
 * repository.
 */
export async function sharedGitFolderOf(folder: string): Promise<string> {
	if (!existsSync(folder)) return "";
	return (await tryGit(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).out;
}

export const isBranchName = async (cwd: string, name: string) =>
	(await tryGit(cwd, ["check-ref-format", branchRef(name)])).code === 0;

/** Adds a worktree at `path`: on a new branch from `commit`, or on no branch at all when none is given. */
export async function addWorktree(
	repository: string,
	{ path, commit, branch }: { path: string; commit: string; branch?: string },
	signal?: AbortSignal,
): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const branchOptions = branch === undefined ? ["--detach"] : ["--no-track", "-B", branch];
	await git(repository, ["worktree", "add", "--quiet", ...branchOptions, path, commit], signal);
}

/**
 * Removes one of the plugin's worktrees, whatever state a crash left it in, with everything in it. Whether something
 * there is still needed has to be checked before.
 */
export async function removeWorktree(repository: string, path: string): Promise<void> {
	if (existsSync(repository)) await tryGit(repository, ["worktree", "remove", "--force", "--force", path]);
	await rm(path, { recursive: true, force: true });
}

/** Deletes a branch or another ref. No error when there is none. */
export async function deleteRef(repository: string, ref: string): Promise<void> {
	await tryGit(repository, ["update-ref", "-d", ref]);
}

/**
 * How long a fetch may take, in milliseconds. Without a limit, a remote that never answers would hold up every new
 * feature.
 */
const FETCH_LIMIT = 2 * 60_000;

/**
 * Makes a feature branch where there is none yet. It starts from the newest `base` of the remote, or from the local
 * `base` when the repository has no such remote.
 */
export async function ensureFeatureBranch(
	repository: string,
	{ branch, base, remote }: { branch: string; base: string; remote: string },
	signal?: AbortSignal,
): Promise<void> {
	if ((await commitOf(repository, branchRef(branch))) !== "") return;
	if (!(await isBranchName(repository, branch))) throw new Error(`${branch} is no branch name git takes`);
	const remotes = (await git(repository, ["remote"])).split("\n");
	let startRef = branchRef(base);
	if (remote !== "" && remotes.includes(remote)) {
		startRef = `refs/remotes/${remote}/${base}`;
		const timeLimit = AbortSignal.timeout(FETCH_LIMIT);
		const signalOrLimit = signal === undefined ? timeLimit : AbortSignal.any([signal, timeLimit]);
		await git(
			repository,
			["fetch", "--quiet", "--no-tags", remote, `+${branchRef(base)}:${startRef}`],
			signalOrLimit,
		);
	}
	const commit = await commitOf(repository, startRef);
	if (commit === "") throw new Error(`there is no branch ${base} to start ${branch} from`);
	await git(repository, ["branch", "--no-track", branch, commit]);
}

/** Endings of files that are no code: a change of only these needs no review. */
const NOT_CODE = ["md", "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "pdf"];
/** The same as patterns for `git diff`: everything (`.`) except those files and `LICENSE`. */
const CODE_ONLY = [".", ...NOT_CODE.map((ending) => `:(exclude,icase)*.${ending}`), ":(exclude,glob)**/LICENSE"];
/**
 * A diff that comes out the same whatever a person has set for git: no colours, no tools of their own. A renamed file
 * counts as one deleted and one added.
 */
const DIFF_COMMAND = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames"];

export type ChangedFile = { readonly path: string; readonly added: number; readonly removed: number };

/**
 * The files that `commit` changes compared with where its branch left `target`. What others landed on the target
 * meanwhile is not among them.
 */
export async function changesOf(cwd: string, commit: string, target: string) {
	const base = await git(cwd, ["merge-base", commit, branchRef(target)]);
	const listed = await git(cwd, [...DIFF_COMMAND, "--numstat", "-z", base, commit]);
	const files = listed
		.split("\0")
		.filter((entry) => entry !== "")
		.map((entry): ChangedFile => {
			// A picture or another binary file has no lines: git prints a dash, which counts as 0.
			const [added = "", removed = "", ...path] = entry.split("\t");
			return { path: path.join("\t"), added: Number(added) || 0, removed: Number(removed) || 0 };
		});
	return { base, files };
}

/**
 * A fingerprint of the code that `commit` changes compared with where it left `target`; an empty text when it changes
 * no code. It is made of the changed lines (git's patch id), not of the commit. So it stays the same when the target is
 * merged into the branch, unless that changed lines close to the branch's own, and a review stays good.
 */
export async function fingerprintOf(cwd: string, commit: string, target: string): Promise<string> {
	const base = await git(cwd, ["merge-base", commit, branchRef(target)]);
	const diff = await git(cwd, [...DIFF_COMMAND, "--binary", "--full-index", base, commit, "--", ...CODE_ONLY]);
	if (diff === "") return "";
	const [fingerprint = ""] = (await git(cwd, ["patch-id", "--verbatim"], undefined, `${diff}\n`)).split(" ");
	// An empty text would mean that there is no code to review.
	if (fingerprint === "") throw new Error(`git can't name what ${commit.slice(0, 10)} changes`);
	return fingerprint;
}

/**
 * Puts a worktree on `commit` and removes what an earlier merge left. Files that git ignores stay, such as installed
 * packages.
 */
export async function resetTo(cwd: string, commit: string, signal?: AbortSignal): Promise<void> {
	await git(cwd, ["reset", "--quiet", "--hard"], signal);
	await git(cwd, ["checkout", "--quiet", "--force", "--detach", commit], signal);
	await git(cwd, ["clean", "--quiet", "-ffd"], signal);
}

/**
 * Makes everything `commit` brings one new commit in worktree `cwd`. Answers the files in conflict instead when there
 * are any, and an empty list of them when there was nothing left to merge.
 */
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
	// Exit code 0 of `diff --quiet` means that nothing changed.
	if ((await tryGit(cwd, ["diff", "--cached", "--quiet"], signal)).code === 0) return { conflicts: [] };
	await git(cwd, ["commit", "--quiet", "--cleanup=whitespace", "-m", message], signal);
	return { commit: await commitOf(cwd, "HEAD") };
}

/** The worktree in which a branch is checked out, if any. It can be the project's own folder. */
async function worktreeWithBranch(repository: string, branch: string): Promise<string | undefined> {
	const listed = await git(repository, ["worktree", "list", "--porcelain", "-z"]);
	return listed
		.split("\0\0")
		.map((entry) => entry.split("\0"))
		.find((lines) => lines.includes(`branch ${branchRef(branch)}`))
		?.find((line) => line.startsWith("worktree "))
		?.slice("worktree ".length);
}

/**
 * Moves the branch `target` forward to `commit`, on which the lander's worktree has to be. Answers git's words when
 * that fails, and an empty text when it worked.
 * Where the target is checked out, in most cases in the project's own folder, its files have to follow. So git merges
 * there; it refuses first when a change that isn't committed would be overwritten. Where it isn't checked out, a fetch
 * from the repository into itself moves the branch, and only ever forward.
 * There is no signal here to cut it off: a merge ended half way could leave a person's folder half updated.
 */
export async function fastForward(
	repository: string,
	{ landerWorktree, commit, target }: { landerWorktree: string; commit: string; target: string },
): Promise<string> {
	for (let tries = 1; ; tries++) {
		const targetWorktree = await worktreeWithBranch(repository, target);
		const { code, out, err } =
			targetWorktree === undefined
				? await tryGit(landerWorktree, [
						"fetch",
						"--quiet",
						"--no-tags",
						"--no-write-fetch-head",
						".",
						`HEAD:${branchRef(target)}`,
					])
				: await tryGit(targetWorktree, [
						"merge",
						"--quiet",
						"--ff-only",
						"--no-autostash",
						"--no-overwrite-ignore",
						commit,
					]);
		if (code === 0) return "";
		const errorText = err || out;
		// Another git command is at work there and holds a lock for a moment.
		if (!/\.lock'?: File exists/.test(errorText) || tries >= 10) return errorText;
		await sleep(500);
	}
}

/** The files in worktree `cwd` that aren't committed, as git lists them; an empty text when there are none. */
export const uncommittedFiles = (cwd: string) => git(cwd, ["status", "--porcelain"]);

/** The branch a worktree is on, or the word `HEAD` when it is on none. */
export const checkedOutBranch = (cwd: string) => git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);

/** Whether `tip` is `commit` or came after it. */
export const isCommitIn = async (cwd: string, commit: string, tip: string) =>
	(await tryGit(cwd, ["merge-base", "--is-ancestor", commit, tip])).code === 0;

/**
 * The branch that features start from and go back to: as the remote had it last, or the local one where the remote has
 * none.
 */
export async function baseRefOf(repository: string, base: string, remote: string): Promise<string> {
	const remoteRef = `refs/remotes/${remote}/${base}`;
	return (await commitOf(repository, remoteRef)) === "" ? branchRef(base) : remoteRef;
}

/** The first lines of the messages of the commits that `commit` has and `ref` hasn't, the newest first. */
export async function commitsAhead(repository: string, commit: string, ref: string): Promise<readonly string[]> {
	const listed = await git(repository, ["log", "--format=%s", `${ref}..${commit}`, "--"]);
	return listed.split("\n").filter((line) => line !== "");
}
