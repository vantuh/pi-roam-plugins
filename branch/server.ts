// `Branches { session }` on the server: for a person or an agent present in the session, with Use (a person) or Work
// (an agent) on the machine where the conversation works. Every call reaches the machine anew and runs git there in the
// folder as placed in the machine's spelling: the program itself (no shell), no prompts, no pager, no optional locks.

import {
	type Admission,
	type AdmitSelf,
	allow,
	type Caller,
	type Context,
	type Ctx,
	defineFacet,
	deny,
	type FacetHost,
	type FolderPath,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	PluginError,
	type Reference,
	type SessionId,
	type Watchable,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, type ExecutionEnv, givesTo, placedFolder, Things } from "@earendil-works/pi-roam/v1/server";
import {
	MachineConnections,
	type MachineHost,
	type MachineKeep,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { type Branch, Branches } from "./contract.ts";
import { messages } from "./messages.ts";
import { branchPlugin } from "./plugin.ts";

export default defineFacet((host) => {
	serveBranches(host);
});

function serveBranches(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Branches,
		({ session }, principal, _admitted, self) => {
			const caller = callerOfPrincipal(principal);
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			/** Git in `at`'s folder, the machine rule checked first. */
			const gitAt = (at: LocationInput, ctx: Ctx) => repositoryAt(things, keep.value, session, at, caller, ctx);
			return {
				current: async ({ at }, ctx) => {
					const git = await gitAt(at, ctx).catch((error: unknown) =>
						error instanceof Unreachable ? "unreachable" : null,
					);
					if (!(git instanceof Git)) return git;
					// Throws where there is no repository at all.
					if ((await git.run(["rev-parse", "--git-dir"], ctx)).exitCode !== 0) return null;
					// No name: a detached HEAD. A repository with no commit yet still names its HEAD's reference.
					const named = await git.run(["symbolic-ref", "--short", "-q", "HEAD"], ctx);
					const name = named.exitCode === 0 ? named.stdout.trim() : "";
					return { branch: name === "" ? "HEAD" : name };
				},
				list: async ({ at }, ctx) => branchesOf(await mustRepository(await gitAt(at, ctx), ctx), ctx),
				checkout: async ({ at, branch }, ctx) => {
					const git = await mustRepository(await gitAt(at, ctx), ctx);
					// Only an existing local branch: a name never reaches git as an option.
					const found = (await branchesOf(git, ctx)).find((each) => each.name === branch);
					if (found === undefined) {
						throw invalid("args", `branch: no local branch ${branch}`, {
							message: messages.message("noBranch", branch),
						});
					}
					if (found.worktree === null) await git.must(["switch", found.name], ctx);
					return { branch: found.name, worktree: found.worktree };
				},
				create: async ({ at, branch }, ctx) => {
					const git = await mustRepository(await gitAt(at, ctx), ctx);
					const wanted = await checkedName(git, branch, ctx);
					// At the current commit: uncommitted changes stay, an existing branch is git's refusal, never an overwrite.
					await git.must(["switch", "-c", wanted], ctx);
					return { branch: wanted };
				},
			};
		},
		{ admit: admitPresent },
	);
}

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
class Git {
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

/**
 * Git in `at`'s folder for `caller` in `session`: Use (a person) or Work (an agent) on its machine, read now, then the
 * machine reached and the folder placed in its spelling.
 */
async function repositoryAt(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	session: SessionId,
	at: LocationInput,
	caller: Caller,
	ctx: Ctx,
): Promise<Git> {
	const machine: MachineId = at.machine;
	const reach = await placeReachNow(things, { workspace: session, machine }, caller, ctx);
	if (reach.kind === "none") throw forbidden(reach.denial.text, { message: reach.denial.message });
	if (reach.kind !== "use")
		throw forbidden("branch: Use on the machine is needed", { message: messages.message("noUse") });
	const on = await reached(things, keep, session, machine, ctx);
	const placed = await placedFolder(on.env, at.folder, ctx);
	if (!placed.ok) throw invalid("args", `branch: no folder ${at.folder}`, { message: messages.message("noFolder") });
	return new Git(on.env, placed.value);
}

/** `git`, refused unless its folder is in a repository. */
async function mustRepository(git: Git, ctx: Ctx): Promise<Git> {
	if ((await git.run(["rev-parse", "--git-dir"], ctx)).exitCode !== 0) {
		throw invalid("args", `branch: ${git.folder} is in no repository`, { message: messages.message("noRepository") });
	}
	return git;
}

/** The refusal of a machine that can't be reached now. */
class Unreachable extends PluginError {
	constructor(words: string) {
		super(branchPlugin.id("unreachable"), words, { message: messages.message("unreachable") });
	}
}

/** Machine `machine`'s host as the server reaches it in `session` now; refused when it can't. */
async function reached(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	session: SessionId,
	machine: MachineId,
	context: Context,
): Promise<MachineHost> {
	let host: MachineHost | undefined;
	try {
		host = await reachMachine(things, keep, session, machine, context);
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		throw new Unreachable(`branch: machine ${machine} can't be reached: ${String(error)}`);
	}
	if (host === undefined) throw new Unreachable(`branch: no machine ${machine}`);
	return host;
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
 * The local branches of `git`'s repository; those another worktree has checked out say where. The folder's own
 * worktree is told by its top level as git prints it, as `worktree list` prints its paths.
 */
async function branchesOf(git: Git, ctx: Ctx): Promise<Branch[]> {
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

/**
 * `name` unchanged, or a refusal: git's own rules for a branch name, minus the shorthands it expands (`@{-1}` names
 * somebody else's branch) and a name starting with `-`, which must never reach git as an option.
 */
async function checkedName(git: Git, name: string, ctx: Ctx): Promise<string> {
	const refused = invalid("args", `branch: invalid name ${name}`, { message: messages.message("badName", name) });
	if (name.startsWith("-")) throw refused;
	const out = await git.run(["check-ref-format", "--branch", name], ctx);
	if (out.exitCode !== 0 || out.stdout.trim() !== name) throw refused;
	return name;
}

const NOT_HERE: Admission<never> = deny("branch: not present in this session", messages.message("notPresent"));
const PRESENT: Admission<Record<string, never>> = allow({});

/** A person or an agent present in the session (`givesTo`). */
function admitPresent(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	const answers = givesTo(self, session, callerOfPrincipal(principal));
	return self.derive([answers], ([given]) => (Object.hasOwn(given, session) ? PRESENT : NOT_HERE));
}
