// Running git and the project's own commands on this device. After `shared/git.ts` and `shared/command.ts` of Ultimate
// (MIT, https://github.com/HazAT/ultimate).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter } from "node:path";

/**
 * Variables of the server that a command must not inherit. Those of git would point it at another repository than the
 * folder it runs in; those of Node are meant for the server itself.
 */
const REMOVED_ENV = [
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

/**
 * The environment a command runs in: the server's, plus the folders where tools are usually installed. An app that was
 * started from the Dock doesn't know those.
 */
function commandEnv(more: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...process.env, ...more };
	for (const name of REMOVED_ENV) delete env[name];
	const path = (env.PATH ?? "").split(delimiter);
	const tools = ["/opt/homebrew/bin", "/usr/local/bin", `${homedir()}/.local/bin`];
	env.PATH = [...path, ...tools.filter((folder) => !path.includes(folder))].join(delimiter);
	return env;
}

/** Settings for every git command here, whatever a person has set for themselves. */
const GIT_CONFIG = [
	// No hooks of the repository for the plugin's own merges and worktrees: one that hangs would stop the lander.
	"core.hooksPath=/dev/null",
	"commit.gpgSign=false",
	"rerere.enabled=false",
	"gc.auto=0",
	"maintenance.auto=false",
	"status.showUntrackedFiles=normal",
	// Code reads what git prints.
	"color.ui=false",
].flatMap((entry) => ["-c", entry]);

/** Nobody sits at this git: it prints in English and never asks for a password or opens an editor. */
const GIT_ENV = {
	LC_ALL: "C",
	GIT_TERMINAL_PROMPT: "0",
	GIT_ASKPASS: "true",
	SSH_ASKPASS_REQUIRE: "never",
	GIT_EDITOR: "true",
};

export type ProgramResult = { readonly code: number; readonly out: string; readonly err: string };

type RunOptions = {
	readonly cwd: string;
	readonly signal?: AbortSignal | undefined;
	readonly env?: Readonly<Record<string, string>>;
	/** In milliseconds: how long it may run in all, and how long it may print nothing. */
	readonly totalLimit?: number;
	readonly silenceLimit?: number;
	readonly input?: string;
	/** Keep only the end of what it prints (`TAIL_KEPT`), for commands that may print a lot. Left out: all of it. */
	readonly tail?: boolean;
};

/**
 * A command that has to stop is asked first (SIGTERM). If it is still there after this many milliseconds, it is killed.
 */
const KILL_DELAY = 5_000;

/** How many characters are kept with `tail`. */
const TAIL_KEPT = 200_000;

/**
 * Runs a program and answers its exit code and what it printed. `why` says why it was stopped, and is empty when it
 * ended by itself.
 * The program gets a process group of its own (`detached`). That way everything it started ends with it, however it
 * ends, and no server or watcher of a check stays behind.
 */
function run(
	program: string,
	args: readonly string[],
	options: RunOptions,
): Promise<ProgramResult & { readonly why: string }> {
	const { cwd, signal, env, totalLimit, silenceLimit, input, tail = false } = options;
	const shortened = (text: string) => (tail ? text.slice(-TAIL_KEPT) : text);
	signal?.throwIfAborted();
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, { cwd, env: commandEnv(env), detached: true, stdio: "pipe" });
		let out = "";
		let err = "";
		let stopReason = "";
		const timers: NodeJS.Timeout[] = [];
		const kill = (signalName: NodeJS.Signals) => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, signalName);
			} catch {
				// The processes have ended already.
			}
		};
		// The first reason counts: a limit may run out while the command is ending.
		const stop = (reason: string) => {
			if (stopReason !== "") return;
			stopReason = reason;
			kill("SIGTERM");
			timers.push(setTimeout(() => kill("SIGKILL"), KILL_DELAY));
		};
		const onAbort = () => stop("stopped");
		signal?.addEventListener("abort", onAbort, { once: true });
		const minutes = (ms: number) => `${Math.round(ms / 6_000) / 10} minutes`;
		if (totalLimit !== undefined)
			timers.push(setTimeout(() => stop(`stopped after ${minutes(totalLimit)}`), totalLimit));
		const silenceTimer =
			silenceLimit === undefined
				? undefined
				: setTimeout(() => stop(`no output for ${minutes(silenceLimit)}`), silenceLimit);
		if (silenceTimer !== undefined) timers.push(silenceTimer);
		child.stdout.setEncoding("utf8").on("data", (text: string) => {
			out = shortened(out + text);
			silenceTimer?.refresh();
		});
		child.stderr.setEncoding("utf8").on("data", (text: string) => {
			err = shortened(err + text);
			silenceTimer?.refresh();
		});
		child.stdin.on("error", () => {});
		child.stdin.end(input ?? "");
		const tidyUp = () => {
			signal?.removeEventListener("abort", onAbort);
			for (const timer of timers) clearTimeout(timer);
		};
		child.once("error", (error) => {
			tidyUp();
			reject(existsSync(cwd) ? error : new Error(`the folder ${cwd} isn't there`, { cause: error }));
		});
		child.once("exit", () => {
			// Whatever the program started and left running is ended too. It could also hold the output open, and then
			// `close` below would never come.
			setTimeout(() => kill("SIGKILL"), 200).unref();
		});
		child.once("close", (code) => {
			tidyUp();
			if (signal?.aborted) reject(signal.reason);
			else resolve({ code: code ?? -1, out: out.trimEnd(), err: err.trimEnd(), why: stopReason });
		});
	});
}

/** Runs git in `cwd` and answers its exit code, also when it failed. */
export function tryGit(
	cwd: string,
	args: readonly string[],
	signal?: AbortSignal,
	input?: string,
): Promise<ProgramResult> {
	return run("git", [...GIT_CONFIG, ...args], { cwd, signal, env: GIT_ENV, ...(input !== undefined && { input }) });
}

/** Runs git in `cwd` and answers what it printed. When git fails, that is an error with its words. */
export async function git(cwd: string, args: readonly string[], signal?: AbortSignal, input?: string): Promise<string> {
	const { code, out, err } = await tryGit(cwd, args, signal, input);
	if (code !== 0)
		throw new Error(`git ${args.find((arg) => !arg.startsWith("-"))} failed: ${err || out || `exit ${code}`}`);
	return out;
}

/** How long a check or a setup command may run in all, and how long without printing anything. */
const TOTAL_LIMIT = 30 * 60_000;
const SILENCE_LIMIT = 10 * 60_000;
/** How many characters of a command's output an agent gets to read, from the end. */
const OUTPUT_SHOWN = 4_000;

/**
 * Runs after a command that would succeed: fails it when its last pipeline had a part before the last one that failed,
 * as in `npm test | tail`. Bash goes by the last part alone. Not `pipefail`: with that `yes | head -1` fails too, as
 * `yes` is ended by SIGPIPE (141) when `head` has read enough. Where the last part failed as well, an `if` or a `!` made
 * a success of that, and it is one. Written for the bash 3.2 of a Mac.
 */
const CHECK_PIPE = `
s=("$?" "\${PIPESTATUS[@]}")
[ "$s" = 0 ] || exit "$s"
[ "\${s[@]: -1}" = 0 ] || exit 0
for c in "\${s[@]}"; do
	[ "$c" = 0 ] || [ "$c" = 141 ] || {
		echo "A part before a pipe failed (exit $c), so this command fails. If that part may fail: { ... || true; } | ..."
		exit "$c"
	}
done`;

export type CommandResult = { readonly ok: boolean; readonly why: string; readonly output: string };

/** Runs one of the project's own commands, a check or a setup command, in bash. */
export async function runCommand(
	command: string,
	{ cwd, signal, env }: Pick<RunOptions, "cwd" | "signal" | "env">,
): Promise<CommandResult> {
	const limits: RunOptions = {
		cwd,
		signal,
		totalLimit: TOTAL_LIMIT,
		silenceLimit: SILENCE_LIMIT,
		tail: true,
		...(env && { env }),
	};
	// `exec 2>&1` puts errors among the other output, in the order they came.
	const { code, out, why } = await run("bash", ["-c", `exec 2>&1\n${command}${CHECK_PIPE}`], limits);
	const output = out.slice(-OUTPUT_SHOWN);
	return code === 0 && why === "" ? { ok: true, why: "", output } : { ok: false, why: why || `exit ${code}`, output };
}

/** Runs a program without a shell, so nothing in its arguments can be taken for a command. For `gh` and `glab`. */
export const runProgram = (program: string, args: readonly string[], cwd: string, signal?: AbortSignal) =>
	run(program, args, { cwd, signal, totalLimit: 2 * 60_000 });
