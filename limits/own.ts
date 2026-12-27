// The plugin's own name, shared by its worker and server facets: `PiLogin`, where a session's worker reports
// Anthropic's windows read with Pi Roam's own login.

import { bool, method, obj, Server } from "@earendil-works/pi-roam/v1";
import { ProviderUsage } from "./contract.ts";
import { limitsPlugin } from "./plugin.ts";

/** For sessions' workers only (`server.ts`). Never a token: a worker reads the windows itself and reports them. */
export const PiLogin = limitsPlugin.remote("pi-login", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** Whether the caller should read the windows now: no worker did lately. */
		due: method(obj({}), bool()),
		report: method(ProviderUsage),
	},
});
