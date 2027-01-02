// Git in the folder where a conversation works: the program itself (no shell), no prompts, no pager, no optional locks,
// and what the badge and its menu ask it for.

import { type Context, type Ctx, type FolderPath, invalid, withCancel } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { Branch } from "./contract.ts";
import { messages } from "./messages.ts";

/** How long one git command may run. */
const GIT_TIMEOUT_MS = 15_000;

/** The output a command keeps. */
const OUTPUT_MAX = 256 * 1024;

/** Nothing waits on a person, nothing reads the system's configuration. */
const GIT_ENV: Record<string, string> = {
	GIT_OPTIONAL_LOCKS: "0",
	GIT_TERMINAL_PROMPT: "0",
	GIT_PAGER: "cat",
	LC_ALL: "C",
};

/** A git command's exit code, stdout and stderr. */
type GitOutput = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

/** Git in one folder of a machine. */
export class Git {
	readonly #env: ExecutionEnv;
	readonly folder: FolderPath;

	constructor(env: ExecutionEnv, folder: FolderPath) {
		this.#env = env;
		this.folder = folder;
	}

	/** `git <args>` in the folder; refused only when it can't run at all. */
	async run(args: readonly string[], context: Context): Promise<GitOutput> {
		const run = withCancel(context);
		let stdout = "";
		let stderr = "";
		const result = await this.#env.exec(
			["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "color.ui=false", ...args],
			{
				cwd: this.folder,
				timeout: GIT_TIMEOUT_MS,
				env: GIT_ENV,
				onOutput: (text, _context, info) => {
					if (info.stream === "stderr") {
						if (stderr.length < OUTPUT_MAX) stderr += text;
					} else if (stdout.length < OUTPUT_MAX) stdout += text;
				},
			},
			run.context,
		);
		if (result.ok) return { exitCode: result.value.exitCode, stdout, stderr };
		context.abortSignal?.throwIfAborted();
		const words =
			result.error.code === "timeout"
				? "it took too long"
				: result.error.code === "spawn_error"
					? "git is not installed on this machine"
					: result.error.message;
		throw invalid("args", `branch: git ${words}`, { message: messages.message("failed", words) });
	}

	/** As `run`, refused in git's own words unless it exits 0. */
	async must(args: readonly string[], context: Context): Promise<GitOutput> {
		const out = await this.run(args, context);
		if (out.exitCode !== 0) {
			const words = out.stderr.trim().split("\n")[0] ?? `exit ${out.exitCode}`;
			throw invalid("args", `branch: git ${args[0] ?? ""}: ${words}`, {
				message: messages.message("failed", words),
			});
		}
		return out;
	}
}

/** `git`, refused unless its folder is in a repository. */
export async function mustRepository(git: Git, ctx: Ctx): Promise<Git> {
	if ((await git.run(["rev-parse", "--git-dir"], ctx)).exitCode !== 0) {
		throw invalid("args", `branch: ${git.folder} is in no repository`, { message: messages.message("noRepository") });
	}
	return git;
}

/**
 * The local branches of `git`'s repository; those another worktree has checked out say where. The folder's own
 * worktree is told by its top level as git prints it, as `worktree list` prints its paths.
 */
export async function branchesOf(git: Git, ctx: Ctx): Promise<Branch[]> {
	const { stdout } = await git.must(["for-each-ref", "--format=%(refname:short)", "refs/heads"], ctx);
	const top = (await git.must(["rev-parse", "--show-toplevel"], ctx)).stdout.replace(/\n$/, "");
	const places = await checkedOut(git, ctx);
	return stdout
		.split("\n")
		.filter((name) => name !== "")
		.map((name) => {
			const path = places.get(name);
			return { name, worktree: path === undefined || path === top ? null : path };
		});
}

/** The folder of every worktree that has a branch checked out, by branch; a prunable one left out. */
async function checkedOut(git: Git, ctx: Ctx): Promise<Map<string, string>> {
	// NUL-separated, so a folder name with a newline or a quote comes back as it is.
	const { stdout } = await git.must(["worktree", "list", "--porcelain", "-z"], ctx);
	const places = new Map<string, string>();
	let path: string | undefined;
	let name: string | undefined;
	let gone = false;
	const flush = () => {
		if (path !== undefined && name !== undefined && !gone) places.set(name, path);
		path = undefined;
		name = undefined;
		gone = false;
	};
	for (const field of stdout.split("\0")) {
		if (field === "") flush();
		else if (field.startsWith("worktree ")) path = field.slice("worktree ".length);
		else if (field.startsWith("branch refs/heads/")) name = field.slice("branch refs/heads/".length);
		else if (field.startsWith("prunable")) gone = true;
	}
	flush();
	return places;
}

/**
 * `name` unchanged, or a refusal: git's own rules for a branch name, minus the shorthands it expands (`@{-1}` names
 * somebody else's branch) and a name starting with `-`, which must never reach git as an option.
 */
export async function checkedName(git: Git, name: string, ctx: Ctx): Promise<string> {
	const refused = invalid("args", `branch: invalid name ${name}`, { message: messages.message("badName", name) });
	if (name.startsWith("-")) throw refused;
	const out = await git.run(["check-ref-format", "--branch", name], ctx);
	if (out.exitCode !== 0 || out.stdout.trim() !== name) throw refused;
	return name;
}
