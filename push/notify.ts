// What makes a notification: a session's run that ends while nobody is at Pi. The sessions are followed as `finished`'s
// page does (`RunEnds`), the open pages are asked (`AtPi`), and when none answers in time every device gets a push.

import { setTimeout } from "node:timers/promises";
import {
	bool,
	type Context,
	contribute,
	event,
	type FacetHost,
	method,
	obj,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type SelectionRow,
	untilAborted,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { type Outcome, RunEnds } from "../finished/run-ends.ts";
import { Asked, Sessions } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";
import { type PushStore, storeOf, withoutDevices } from "./store.ts";
import { sendPush } from "./web-push.ts";

const BODIES: Record<Outcome, string> = { finished: "Finished", failed: "Stopped with an error" };

/** How long the open pages have to say that somebody is at one of them. */
const ANSWER_MS = 2000;

/** Whether somebody is at a page of Pi now, asked of the pages: only one that is open, awake and linked can say so. */
export const AtPi = pushPlugin.local("at-pi", {
	version: 1,
	params: {},
	members: { asked: event(Asked), here: method(), ask: method(obj({}), bool()) },
});

/** Serves `AtPi`, and sends as runs end. */
export function notifyOfRunEnds(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(AtPi, (_params, self) => {
		const asked = self.events<Record<never, never>>();
		let answers = Promise.withResolvers<boolean>();
		return {
			asked,
			here: async () => {
				answers.resolve(true);
				answers = Promise.withResolvers();
				return null;
			},
			ask: async () => {
				const { promise } = answers;
				asked.emit({});
				return Promise.race([promise, setTimeout(ANSWER_MS, false)]);
			},
		};
	});

	contribute(host, pushPlugin.id("run-ends"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const atPi = self.get(AtPi, {});
		self.onLive(async (ctx) => {
			const store = storeOf(runtime.value.dataDir);
			const tell = async (session: WorkspaceId, name: string, outcome: Outcome) => {
				if (await atPi.ask({}, ctx)) return;
				await notifyAll(store, JSON.stringify({ title: name || "Pi", body: BODIES[outcome], session }), ctx);
			};
			const runs = new RunEnds((session, name, outcome) => {
				tell(session, name, outcome).catch((error: unknown) => {
					if (ctx.abortSignal?.aborted !== true) reportError(`push: session ${session}'s run end`, error, ctx);
				});
			});
			await runtime.value.host.root(async (root) => {
				const { list } = await root.get(SelectionList, {
					screen: pushPlugin.id("server"),
					selection: Sessions.name,
					workspace: PI_WORKSPACE,
				});
				const watch = await list.watch(root);
				// A Selection of sessions alone: each row's key is its workspace's id.
				const follow = (rows: readonly SelectionRow[]) => runs.follow(rows as readonly SelectionRow<WorkspaceId>[]);
				try {
					follow(watch.value.rows);
					watch.start(async (call) => {
						if (call.kind === "value") follow(call.value.rows);
					});
					await untilAborted(root);
				} finally {
					runs.close();
					await watch.stop();
				}
			}, ctx);
		});
	});
}

/**
 * Sends `payload` to every device; the ones a push service says are gone (404, 410) are forgotten, any other failure is
 * reported with the service's name alone: an endpoint is a secret.
 */
async function notifyAll(store: PushStore, payload: string, context: Context): Promise<void> {
	const file = await store.read();
	if (file.contact === null || file.vapid === null || file.devices.length === 0) return;
	const { contact, vapid } = file;
	const gone = new Set<string>();
	await Promise.all(
		file.devices.map(async (device) => {
			const service = new URL(device.endpoint).host;
			try {
				const status = await sendPush(device, payload, contact, vapid);
				if (status === 404 || status === 410) gone.add(device.endpoint);
				else if (status >= 300) throw new Error(`push: it answered ${status}`);
			} catch (error) {
				// The device stays for the next time.
				reportError(`push: ${service} did not take a notification`, error, context);
			}
		}),
	);
	if (gone.size > 0) await store.update((current) => ({ file: withoutDevices(current, gone), result: null }));
}
