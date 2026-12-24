// Push on the server: the service worker's script (a public route: a worker's script is fetched without the page's
// sign-in), `Push {}` for the owners' pages, `RunEnds { session }` for a session's own worker, and the Selection the
// pages follow. A run's end (the worker waited a moment already) sends to every device unless a page on screen and in
// focus saw that session stop working (`seen`), or the session works again (a subagent's report started the next
// run). The sends go to the browsers' push services, signed with the Pi's VAPID keys and encrypted for each device
// (`web-push.ts`); a device that answers 404 or 410 is gone and forgotten, any other failure keeps it. The same end
// shows a native notification on this Mac (`native.ts`), whose press `Push.open` hands to the desktop app's page.

import {
	allow,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	type Host,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, ServerRuntime, serveSelections, Things } from "@earendil-works/pi-roam/v1/server";
import { type Outcome, Push, RunEnds, WORKER_URL, WorkingSessions } from "./contract.ts";
import { notifyMac } from "./native.ts";
import { pushPlugin } from "./plugin.ts";
import { contactOf, deviceOf, endpointOf, PushStore, withDevice, withoutDevices } from "./store.ts";
import { WORKER_SOURCE } from "./sw.ts";
import { generateVapidKeys, sendPush } from "./web-push.ts";

/** A session seen stopping this recently was watched: its run's end sends nothing. */
const SEEN_MS = 15_000;

/** How long one push service may take. */
const SEND_TIMEOUT_MS = 10_000;

/** How long a push service keeps a push for a device that is off. */
const TTL_SECONDS = 60 * 60;

const BODIES: Record<Outcome, string> = { finished: "Finished", failed: "Stopped with an error" };

/** When a page last saw each session stop working; shared by both objects, forgotten at a reload. */
const seen = new Map<SessionId, number>();

/** The newest press of a native notification, and the `Push` objects' states that show it. */
type OpenRequest = { session: SessionId; at: number } | null;
let opening: OpenRequest = null;
const openStates = new Set<{ set(value: OpenRequest): void }>();

function requestOpen(session: SessionId): void {
	opening = { session, at: Date.now() };
	for (const state of openStates) {
		try {
			state.set(opening);
		} catch {
			// That object ended (a reload): its state went with it.
			openStates.delete(state);
		}
	}
}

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
	serveSelections(host, [WorkingSessions]);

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

	host.serve(
		Push,
		(_params, _principal, _admitted, self) => {
			const store = storeOf(self.registry(ServerRuntime).value.dataDir);
			const open = self.writable<OpenRequest>(opening);
			openStates.add(open);
			return {
				// A JSON watchable of the native one: a state member's shape.
				open: self.derive([open], ([value]) => value),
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
				seen: async ({ session }) => {
					const now = Date.now();
					for (const [each, at] of seen) if (now - at > SEEN_MS) seen.delete(each);
					seen.set(session, now);
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		RunEnds,
		({ session }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const store = storeOf(runtime.value.dataDir);
			return {
				ended: async ({ outcome }, ctx) => {
					const at = seen.get(session);
					if (at !== undefined && Date.now() - at < SEEN_MS) return null;
					const { working, name } = await sessionNow(runtime.value.host, session, ctx);
					if (working) return null;
					const title = name || "Pi";
					void notifyMac(title, BODIES[outcome], session, (pressed) => requestOpen(pressed as SessionId));
					const payload = JSON.stringify({ title, body: BODIES[outcome], session });
					await notifyAll(store, payload).catch((error: unknown) =>
						reportError(`push: sending for session ${session}`, error, ctx),
					);
					return null;
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("push: a session's own worker only"),
				),
		},
	);
});

/** Whether session `session` works now (a run under way, a subagent's too) and its name, as the server. */
async function sessionNow(
	host: Host<PiRoamPrincipal>,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<{ working: boolean; name: string }> {
	let working = false;
	let name = "";
	await host.root(async (server) => {
		const things = await server.get(Things, {});
		try {
			const [facts] = await things.factsOf({ rows: [session] }, server);
			working = facts?.attention === "working";
		} finally {
			things.release();
		}
		const ref = await server.get(Workspace, { workspace: session });
		try {
			name = ref.info.value.name;
		} finally {
			ref.release();
		}
	}, ctx);
	return { working, name };
}

/** Sends `payload` to every device; the ones a push service says are gone (404, 410) are forgotten. */
async function notifyAll(store: PushStore, payload: string): Promise<void> {
	const file = await store.read();
	if (file.contact === null || file.vapid === null || file.devices.length === 0) return;
	const options = { subject: file.contact, vapid: file.vapid, ttlSeconds: TTL_SECONDS, timeoutMs: SEND_TIMEOUT_MS };
	const gone = new Set<string>();
	await Promise.all(
		file.devices.map(async (device) => {
			try {
				const status = await sendPush(device, payload, options);
				if (status === 404 || status === 410) gone.add(device.endpoint);
			} catch {
				// A network fault or a timeout is passing: the device stays for the next time.
			}
		}),
	);
	if (gone.size > 0) await store.update((current) => ({ file: withoutDevices(current, gone), result: null }));
}
