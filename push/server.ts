// Push on the server: the service worker's script and `Push {}` for the owners' pages. What makes a notification and sends
// it is in `notify.ts`.

import { contribute, defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Push, Sessions, WORKER_URL } from "./contract.ts";
import { AtPi, notifyOfRunEnds } from "./notify.ts";
import { pushPlugin } from "./plugin.ts";
import { contactOf, deviceOf, endpointOf, storeOf, withDevice, withoutDevices } from "./store.ts";
import { WORKER_SOURCE } from "./sw.ts";
import { generateVapidKeys } from "./web-push.ts";

const script = new TextEncoder().encode(WORKER_SOURCE);

export default defineFacet((host) => {
	serveSelections(host, [Sessions]);

	// A worker's script is fetched without the page's sign-in.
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

	notifyOfRunEnds(host);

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
