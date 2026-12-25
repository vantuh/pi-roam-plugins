// The two timers on every bash call, as one Durable extension, adapted from pi-durable-agent's `bash-timeout`
// extension. Both read the limits in force at the call (`limitsNow`: the nearest Bash limits thing the agent holds with
// Use; none: no limits, the call runs as the model sent it).
//
// - The ceiling: `beforeTool` sets the call's `timeout` (seconds) to the limit when the model gave none, an invalid one
//   or a longer one; a shorter one stays. The environment kills the command's process group at its timeout and the
//   model gets `Command timed out after N seconds` with what it printed. When the limit is what applied, `afterTool`
//   adds that it was the agents' shared limit, not a timeout the model asked for. The decision is the call task's memo,
//   so a resumed attempt can't run on one timeout and be reported as another.
// - The idle guard: a wrap on `bash`. No output on either stream for the idle limit cancels a child of the call's
//   context: the environment kills the command and the caller's own Stop still reaches it. The model reads one error
//   diagnostic, `bash_idle`. A normal end, a timeout and the caller's abort are rethrown untouched.
//
// No module of the plugin's: this file imports only Pi Roam's API, so a test runs it in a real Durable harness.

import { type Context, withCancel } from "@earendil-works/pi-roam/v1";
import {
	defineExtension,
	type Extension,
	hook,
	type ToolExecutionResult,
	type ToolRegistration,
	ToolTask,
	type Wrap,
	wrapTool,
} from "@earendil-works/pi-roam/v1/worker";

/** The limits a call runs under: both timers. */
export type BashLimits = { readonly minutes: number; readonly idleSeconds: number };

/** The tool the timers are on: Durable's bash, the same name in a script's nested calls. */
export const BASH = "bash";

/** The diagnostic code of a result the idle guard wrote. */
export const IDLE_CODE = "bash_idle";

/** The memo of a call's task holding the timeout it was admitted with (seconds), `null`: the model's own stays. */
const LIMIT_MEMO = "vantuh.bash-timeout.limit";

/** What Durable's bash says when the environment kills the command at its timeout. */
const TIMED_OUT = "Command timed out after ";

/** What the model reads when the idle guard killed its command: silence plus why, or it retries the same silence. */
export function idleMessage(seconds: number): string {
	return `No output for ${seconds}s, so the command was killed. Retry with a command that prints progress, or find out why it is silent.`;
}

/** `30 s` or `10 min`: a wait under a minute is not rounded to nothing. */
export function waitOf(seconds: number): string {
	return seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
}

/** The limit in seconds when the call has to run on it, `null` when the timeout the model asked for is short enough. */
export function decisionFor(limit: number, asked: unknown): number | null {
	return typeof asked === "number" && asked > 0 && asked <= limit ? null : limit;
}

/** Whether the result is Durable reporting the command it killed at its timeout. */
function isTimeout(result: ToolExecutionResult): boolean {
	return (
		result.isError === true &&
		(result.diagnostics ?? []).some(
			(diagnostic) => diagnostic.code === "tool_error" && diagnostic.message.startsWith(TIMED_OUT),
		)
	);
}

/**
 * Durable's message gives the seconds but not whose clock they were, so the model reads the agents' shared limit as a
 * timeout of its own. One sentence says which it was and what to do instead of retrying the same command.
 */
export function ceilingResult(result: ToolExecutionResult, seconds: number): ToolExecutionResult {
	return {
		...result,
		diagnostics: (result.diagnostics ?? []).map((diagnostic) =>
			diagnostic.code === "tool_error" && diagnostic.message.startsWith(TIMED_OUT)
				? {
						...diagnostic,
						message: `${diagnostic.message} — the agents' shared bash limit (${waitOf(seconds)}), not a timeout you asked for. The command was killed, not finished: the output above is everything it printed. Split it into smaller steps or narrow its scope.`,
					}
				: diagnostic,
		),
	};
}

/** Whether an error is the environment reporting the command it killed on abort, rather than a timeout or a throw. */
function isAborted(error: unknown): boolean {
	return typeof error === "object" && error !== null && Reflect.get(error, "code") === "aborted";
}

/** The wrap needs only the tool's name: the bash it wraps is whichever the harness installed. */
const BASH_TOOL = { name: BASH } as ToolRegistration;

/**
 * The idle guard: `bash` killed when it prints nothing for `idleNow()` seconds (read at the call's start; `undefined`:
 * no guard), and an error result saying so. Everything else is left exactly as the tool returned or threw it.
 */
export function idleGuard(idleNow: () => number | undefined): Wrap {
	return wrapTool(BASH_TOOL, (inner) => ({
		...inner,
		execute: async (args, api, context: Context) => {
			const seconds = idleNow();
			if (seconds === undefined) return await inner.execute(args, api, context);
			const child = withCancel(context);
			let killed = false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			// Rearmed by every chunk: progress, on either stream, is what says the command is alive.
			const watch = () => {
				clearTimeout(timer);
				timer = setTimeout(() => {
					killed = true;
					child.cancel(new Error(`no output for ${seconds}s`));
				}, seconds * 1000);
			};
			const observed: typeof api = {
				...api,
				output: (chunk, skipped) => {
					api.output(chunk, skipped);
					watch();
				},
			};
			watch();
			try {
				return await inner.execute(args, observed, child.context);
			} catch (error) {
				// A timeout is reported ahead of an abort, and the caller's own abort is not ours to report.
				if (!killed || context.abortSignal?.aborted === true || !isAborted(error)) throw error;
				return {
					isError: true,
					diagnostics: [{ severity: "error", code: IDLE_CODE, message: idleMessage(seconds) }],
				};
			} finally {
				clearTimeout(timer);
			}
		},
	}));
}

/** The extension with both timers, named `name`, under the limits `limitsNow()` gives at each call. */
export function bashTimeoutExtension(name: string, limitsNow: () => BashLimits | undefined): Extension {
	return defineExtension({
		name,
		wraps: [idleGuard(() => limitsNow()?.idleSeconds)],
		hooks: [
			hook(ToolTask, {
				beforeTool: async (call, api, context) => {
					if (call.name !== BASH) return undefined;
					const limits = limitsNow();
					const limit = limits === undefined ? null : decisionFor(limits.minutes * 60, call.arguments.timeout);
					// Read, never decided again: the answer the call was admitted with is the one it keeps, so a change of the
					// limits mid-call can't make the timeout it runs with and the note disagree.
					const applied = await api.memo<number | null>(LIMIT_MEMO, limit, context);
					return applied === null ? undefined : { arguments: { ...call.arguments, timeout: applied } };
				},
				afterTool: async (call, result, api, context) => {
					if (call.name !== BASH || !isTimeout(result)) return undefined;
					const applied = await api.memo<number | null>(LIMIT_MEMO, context);
					return applied === null || applied === undefined ? undefined : ceilingResult(result, applied);
				},
			}),
		],
	});
}
