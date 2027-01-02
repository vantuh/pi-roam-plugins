// The plugin's names shared by its facets: `Push {}` for the owners' pages (this device's subscription, and whether
// somebody is at Pi), the Selection of sessions the server follows, and the service worker's address.

import { bool, method, nul, obj, Server, str, union } from "@earendil-works/pi-roam/v1";
import { sessionsFor } from "../finished/run-ends.ts";
import { pushPlugin } from "./plugin.ts";

/** The service worker's script; its scope is its folder, so it never takes the page from Pi Roam's own worker. */
export const WORKER_URL = pushPlugin.route("sw.js");
export const WORKER_SCOPE = pushPlugin.route("");

/** The channel the service worker asks the open pages on to show a session (a pressed notification). */
export const OPEN_CHANNEL = "vantuh.push.open";

/**
 * Where the service worker leaves the last pressed notification ({ session, at }) for a page that loads or wakes later:
 * iOS opens a killed Home Screen app at its start address, not `openWindow`'s, and a page still loading misses the
 * channel. A Cache Storage entry, which the worker and the pages share.
 */
export const OPEN_CACHE = "vantuh.push.open";
export const OPEN_KEY = pushPlugin.route("open");

/** A push service's address, as the browser gives it. */
const Endpoint = str({ min: 1, max: 2048 });

/** What `Push.asked` carries: nothing but that it was asked. */
export const Asked = obj({});

/** A host's name that says nothing outside this machine or its network, so no contact for a push service. */
export const LOCAL_HOST = /(^|\.)(localhost|local|internal)$|^\d+\.\d+\.\d+\.\d+$|^\[/;

export const Push = pushPlugin.remote("push", {
	// The page and the server reload together.
	version: 1,
	params: {},
	hostAddress: () => Server(),
	// Owners only (`admitOwner`): the subscriptions are the Pi's.
	admission: obj({}),
	state: {},
	methods: {
		/** The contact saved, and whether the device with `endpoint` is subscribed. */
		device: method(
			obj({ endpoint: union([Endpoint, nul()]) }),
			obj({ contact: union([str(), nul()]), subscribed: bool() }),
		),
		/** Saves the contact (an email or a public https address) and makes the keys once; answers the public key. */
		prepare: method(obj({ contact: str({ min: 1, max: 200 }) }), obj({ publicKey: str() })),
		/** Keeps this device's subscription (`PushSubscription.toJSON()`'s parts). */
		subscribe: method(
			obj({ endpoint: Endpoint, p256dh: str({ min: 1, max: 200 }), auth: str({ min: 1, max: 100 }) }),
		),
		/** Forgets the device with `endpoint`. */
		unsubscribe: method(obj({ endpoint: Endpoint })),
		/** The answer to `asked`: somebody is at this page now. */
		here: method(),
	},
	events: {
		/** A run ended: a page somebody is at says so at once (`here`), and nothing is sent. */
		asked: Asked,
	},
});

/** The sessions anywhere in Pi, as the server follows them. */
export const Sessions = sessionsFor(pushPlugin);
