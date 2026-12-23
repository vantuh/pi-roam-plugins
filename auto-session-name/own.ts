// The plugin's own names, shared by its worker and server facets: `Namer`, a session's worker's object on the server.

import { bool, method, obj, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { autoNamePlugin } from "./plugin.ts";

/** Session `session`'s name, read and replaced on the server for that session's own worker only (`server.ts`). */
export const Namer = autoNamePlugin.remote("namer", {
	// The worker and the server restart together.
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** The session's name now. */
		name: method(obj({}), str()),
		/** Renames the session to `to` only while its name is still `from`; answers whether it did. */
		rename: method(obj({ from: str({ max: 200 }), to: str({ min: 1, max: 200 }) }), bool()),
	},
});
