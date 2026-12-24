// Push on a session's worker: when a run of the main conversation ends with an answer ("finished") or a failure of its
// own ("failed": not a Stop, a reset or nothing to answer), it waits a moment and tells the server (`RunEnds`), which
// decides whether to push. The wait lets a page that shows the session say it saw it end, and lets a subagent's report
// start the next run first (the session then works again and nothing is sent). Nothing is durable: a worker stopping
// within the wait sends nothing.

import { contribute, defineFacet, reportError } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineExtension,
	GenerationTask,
	hook,
	type RunEnd,
	WorkerBusy,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Outcome, RunEnds } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";

/** How long a run's end waits before the server judges it. */
const SETTLE_MS = 5000;

/** The failures worth a push; a Stop, a reset, an interruption and nothing to answer are not. */
const FAILURES: ReadonlySet<string> = new Set([
	"model_error",
	"no_model",
	"faulted",
	"orphaned",
	"restart_limit",
	"turn_limit",
]);

export default defineFacet((host) => {
	contribute(host, pushPlugin.id("worker"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const settings = self.registry(SessionSettings);
		// A wait under way keeps the worker alive.
		const busy = self.writable(0);
		self.contribute(WorkerBusy, busy);
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: pushPlugin.id("run-ends"),
				hooks: [
					hook(GenerationTask, {
						onRunEnd: (end, api, context) => {
							const now = settings.value;
							if (now?.known !== true || api.conversationId !== conversationId(now.main)) return;
							const outcome = outcomeOf(end);
							if (outcome === undefined) return;
							busy.set(busy.value + 1);
							void new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
								.then(() =>
									chord(async (ctx) => (await ctx.get(RunEnds, { session })).ended({ outcome }, ctx), context),
								)
								.catch((error: unknown) => {
									if (context.abortSignal?.aborted !== true)
										reportError(`push: session ${session}'s run end`, error, context);
								})
								.finally(() => {
									try {
										busy.set(busy.value - 1);
									} catch {
										// The object ended (a reload, the worker's stop): its count went with it.
									}
								});
						},
					}),
				],
			}),
		]);
	});
});

/** What a push says of `end`; `undefined`: nothing to say. */
function outcomeOf(end: RunEnd): Outcome | undefined {
	if (end.kind === "answered") return "finished";
	return FAILURES.has(end.reason) ? "failed" : undefined;
}
