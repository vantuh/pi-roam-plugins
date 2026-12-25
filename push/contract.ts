// The plugin's names shared by its facets: `Push {}` for the owners' pages (this device's subscription, and "I saw that
// session finish"), `RunEnds { session }` for a session's own worker (its main conversation's run ended), the
// Selection of working sessions the page follows, and the service worker's address.

import {
	attention,
	bool,
	method,
	nul,
	num,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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

export const Push = pushPlugin.remote("push", {
	// The page and the server reload together.
	version: 1,
	params: {},
	hostAddress: () => Server(),
	// Owners only (`admitOwner`): the subscriptions are the Pi's.
	admission: obj({}),
	state: {
		/** The session a native notification's press asked the desktop app to show, and when; `null`: none yet. */
		open: union([obj({ session: SessionId, at: num() }), nul()]),
	},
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
		/** A page on screen and in focus showed `session` when it stopped working: nobody needs a push for it. */
		seen: method(obj({ session: SessionId })),
	},
});

/** How a run of the main conversation ended, as far as a push tells it. */
export const Outcome = oneOf("finished", "failed");
export type Outcome = Static<typeof Outcome>;

export const RunEnds = pushPlugin.remote("run-ends", {
	// The worker and the server restart together.
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** The main conversation's run ended a moment ago: push unless someone saw it or the session works again. */
		ended: method(obj({ outcome: Outcome })),
	},
});

/** The sessions anywhere in Pi whose agent works now: one leaving the list stopped working. */
export const WorkingSessions = pushPlugin.selection("working", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: attention("working"),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
