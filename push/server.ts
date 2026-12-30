// Push on the server: the service worker's script (a public route: a worker's script is fetched without the page's
// sign-in), `Push {}` for the owners' pages, and the sessions, which it follows as `finished`'s page does (`RunEnds`).
// As a run ends it asks every open page whether somebody is at it (`AtPi`), and sends to every device when none says so
// in time. The sends go to the browsers' push services, signed with the Pi's VAPID keys and encrypted for each device
// (`web-push.ts`); a device that answers 404 or 410 is gone and forgotten, any other failure is reported and keeps it.

import { setTimeout } from "node:timers/promises";
import {
	bool,
	type Context,
	contribute,
	defineFacet,
	event,
	invalid,
	method,
	obj,
	PI_WORKSPACE,
	reportError,
	SelectionList,
	type SelectionRow,
	untilAborted,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { type Outcome, RunEnds } from "../finished/run-ends.ts";
import { Asked, Push, Sessions, WORKER_URL } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";
import { contactOf, deviceOf, endpointOf, PushStore, withDevice, withoutDevices } from "./store.ts";
import { WORKER_SOURCE } from "./sw.ts";
import { generateVapidKeys, sendPush } from "./web-push.ts";

/** How long the open pages have to say that somebody is at one of them. */
const ANSWER_MS = 2000;

/** How long one push service may take. */
const SEND_TIMEOUT_MS = 10_000;

/** How long a push service keeps a push for a device that is off. */
const TTL_SECONDS = 60 * 60;

const BODIES: Record<Outcome, string> = { finished: "Finished", failed: "Stopped with an error" };

/** Whether somebody is at a page of Pi now, asked of the pages: only one that is open, awake and linked can say so. */
const AtPi = pushPlugin.local("at-pi", {
	version: 1,
	params: {},
	members: { asked: event(Asked), here: method(), ask: method(obj({}), bool()) },
});

/** One store per data directory: its changes run one at a time across both objects. */
const stores = new Map<string, PushStore>();

function storeOf(dataDir: string): PushStore {
	let store = stores.get(dataDir);
	if (store === undefined) {
		store = new PushStore(dataDir);
		stores.set(dataDir, store);
	}
	return store;
}

const script = new TextEncoder().encode(WORKER_SOURCE);

export default defineFacet((host) => {
	serveSelections(host, [Sessions]);

	contribute(host, pushPlugin.id("worker-script"), (self) => {
		self.contribute(Http, {
			routes: {
				[`GET ${WORKER_URL}`]: {
					public: true,
					handler: async () => ({
						kind: "bytes",
						mime: "text/javascript; charset=utf-8",
						size: script.byteLength,
						read: async (offset, length) => script.subarray(offset, offset + length),
						// A worker's script is checked for updates at each registration: never kept stale.
						headers: { "Cache-Control": "no-cache" },
					}),
				},
			},
		});
	});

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

	host.serve(
		Push,
		(_params, _principal, _admitted, self) => {
			const store = storeOf(self.registry(ServerRuntime).value.dataDir);
			const atPi = self.get(AtPi, {});
			return {
				device: async ({ endpoint }) => {
					const file = await store.read();
					return {
						contact: file.contact,
						subscribed: endpoint !== null && file.devices.some((device) => device.endpoint === endpoint),
					};
				},
				prepare: ({ contact }) => {
					const subject = contactOf(contact);
					return store.update((file) => {
						const vapid = file.vapid ?? generateVapidKeys();
						return { file: { ...file, contact: subject, vapid }, result: { publicKey: vapid.publicKey } };
					});
				},
				subscribe: ({ endpoint, p256dh, auth }) => {
					const device = deviceOf(endpoint, p256dh, auth);
					return store.update((file) => {
						if (file.vapid === null || file.contact === null)
							throw invalid("args", "push: set the contact before subscribing");
						return { file: withDevice(file, device), result: null };
					});
				},
				unsubscribe: ({ endpoint }) => {
					const gone = new Set([endpointOf(endpoint)]);
					return store.update((file) => ({ file: withoutDevices(file, gone), result: null }));
				},
				here: (ctx) => atPi.here(ctx),
				asked: atPi.asked,
			};
		},
		{ admit: admitOwner },
	);
});

/**
 * Sends `payload` to every device; the ones a push service says are gone (404, 410) are forgotten, any other failure is
 * reported with the service's name alone: an endpoint is a secret.
 */
async function notifyAll(store: PushStore, payload: string, context: Context): Promise<void> {
	const file = await store.read();
	if (file.contact === null || file.vapid === null || file.devices.length === 0) return;
	const options = { subject: file.contact, vapid: file.vapid, ttlSeconds: TTL_SECONDS, timeoutMs: SEND_TIMEOUT_MS };
	const gone = new Set<string>();
	await Promise.all(
		file.devices.map(async (device) => {
			const service = new URL(device.endpoint).host;
			try {
				const status = await sendPush(device, payload, options);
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
