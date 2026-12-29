// Running git and the project's own commands on this device. After `shared/git.ts` and `shared/command.ts` of Ultimate
// (MIT, https://github.com/HazAT/ultimate).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter } from "node:path";

/** What would point git at another repository than the folder it runs in. */
const REPOSITORY_ENV = [
	"GIT_DIR",
	"GIT_COMMON_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES",
	"GIT_NAMESPACE",
	"GIT_PREFIX",
	"NODE_ENV",
	"NODE_OPTIONS",
];

/** The server's environment, with the folders tools live in that an app started from the Dock doesn't have. */
function localEnv(more: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...process.env, ...more };
	for (const name of REPOSITORY_ENV) delete env[name];
	const path = (env.PATH ?? "").split(delimiter);
	const tools = ["/opt/homebrew/bin", "/usr/local/bin", `${homedir()}/.local/bin`];
	env.PATH = [...path, ...tools.filter((folder) => !path.includes(folder))].join(delimiter);
	return env;
}

const GIT_CONFIG = [
	// The plugin's own merges and worktrees never run the repository's hooks: one that hangs would stop the lander.
	"core.hooksPath=/dev/null",
	"commit.gpgSign=false",
	"rerere.enabled=false",
	"gc.auto=0",
	"maintenance.auto=false",
	"status.showUntrackedFiles=normal",
	// What git prints is read by code.
	"color.ui=false",
].flatMap((entry) => ["-c", entry]);

const GIT_ENV = {
	LC_ALL: "C",
	GIT_TERMINAL_PROMPT: "0",
	GIT_ASKPASS: "true",
	SSH_ASKPASS_REQUIRE: "never",
	GIT_EDITOR: "true",
};

export type Result = { readonly code: number; readonly out: string; readonly err: string };

type Limits = {
	readonly cwd: string;
	readonly signal?: AbortSignal | undefined;
	readonly env?: Readonly<Record<string, string>>;
	/** In ms: how long it may run, and how long it may print nothing. */
	readonly total?: number;
	readonly silent?: number;
	readonly input?: string;
	/** Keeps only the end of what it prints, `KEPT` characters; left out, all of it. */
	readonly tail?: boolean;
};

/** How long a stopped process group gets between SIGTERM and SIGKILL. */
const GRACE = 5_000;

/** The most characters kept of a `tail`. */
const KEPT = 200_000;

/** Runs `program`, in a process group of its own that ends with it, however it ends. */
function run(program: string, args: readonly string[], limits: Limits): Promise<Result & { readonly why: string }> {
	const { cwd, signal, env, total, silent, input, tail = false } = limits;
	const kept = (text: string) => (tail ? text.slice(-KEPT) : text);
	signal?.throwIfAborted();
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, { cwd, env: localEnv(env), detached: true, stdio: "pipe" });
		let out = "";
		let err = "";
		let why = "";
		const timers: NodeJS.Timeout[] = [];
		const kill = (name: NodeJS.Signals) => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, name);
			} catch {
				// It has ended already.
			}
		};
		const stop = (reason: string) => {
			if (why !== "") return;
			why = reason;
			kill("SIGTERM");
			timers.push(setTimeout(() => kill("SIGKILL"), GRACE));
		};
		const onAbort = () => stop("stopped");
		signal?.addEventListener("abort", onAbort, { once: true });
		const minutes = (ms: number) => `${Math.round(ms / 6_000) / 10} minutes`;
		if (total !== undefined) timers.push(setTimeout(() => stop(`stopped after ${minutes(total)}`), total));
		const quiet =
			silent === undefined ? undefined : setTimeout(() => stop(`no output for ${minutes(silent)}`), silent);
		if (quiet !== undefined) timers.push(quiet);
		child.stdout.setEncoding("utf8").on("data", (text: string) => {
			out = kept(out + text);
			quiet?.refresh();
		});
		child.stderr.setEncoding("utf8").on("data", (text: string) => {
			err = kept(err + text);
			quiet?.refresh();
		});
		child.stdin.on("error", () => {});
		child.stdin.end(input ?? "");
		const done = () => {
			signal?.removeEventListener("abort", onAbort);
			for (const timer of timers) clearTimeout(timer);
		};
		child.once("error", (error) => {
			done();
			reject(existsSync(cwd) ? error : new Error(`the folder ${cwd} isn't there`, { cause: error }));
		});
		child.once("exit", () => {
			// What it left running in its group goes with it, and so do the pipes it may hold open.
			setTimeout(() => kill("SIGKILL"), 200).unref();
		});
		child.once("close", (code) => {
			done();
			if (signal?.aborted) reject(signal.reason);
			else resolve({ code: code ?? -1, out: out.trimEnd(), err: err.trimEnd(), why });
		});
	});
}

/** Git in `cwd`, whatever it answers. */
export function tryGit(cwd: string, args: readonly string[], signal?: AbortSignal, input?: string): Promise<Result> {
	return run("git", [...GIT_CONFIG, ...args], { cwd, signal, env: GIT_ENV, ...(input !== undefined && { input }) });
}

/** Git's output; a failure throws what it said. */
export async function git(cwd: string, args: readonly string[], signal?: AbortSignal, input?: string): Promise<string> {
	const { code, out, err } = await tryGit(cwd, args, signal, input);
	if (code !== 0)
		throw new Error(`git ${args.find((arg) => !arg.startsWith("-"))} failed: ${err || out || `exit ${code}`}`);
	return out;
}

const TOTAL = 30 * 60_000;
const SILENT = 10 * 60_000;
/** The most of a failed command's output an agent reads. */
const TAIL = 4_000;

export type Ran = { readonly ok: boolean; readonly why: string; readonly output: string };

/** One of the project's commands, by bash: a check or a setup. */
export async function runCommand(
	command: string,
	{ cwd, signal, env }: Pick<Limits, "cwd" | "signal" | "env">,
): Promise<Ran> {
	const limits = { cwd, signal, total: TOTAL, silent: SILENT, tail: true, ...(env && { env }) };
	// Both streams as one, in the order they came.
	const { code, out, why } = await run("bash", ["-c", `exec 2>&1\n${command}`], limits);
	const output = out.slice(-TAIL);
	return code === 0 && why === "" ? { ok: true, why: "", output } : { ok: false, why: why || `exit ${code}`, output };
}

/** A program with its arguments as they are, no shell: the forge's command line. */
export const runProgram = (program: string, args: readonly string[], cwd: string, signal?: AbortSignal) =>
	run(program, args, { cwd, signal, total: 2 * 60_000 });
