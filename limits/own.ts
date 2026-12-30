// The plugin's own name, shared by its worker and server facets: `PiLogin`, where a session's worker reports
// the windows it read with Pi's own logins, and takes the limit reset an owner spends with one.

import { bool, method, nul, obj, opt, Server, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { ProviderUsage } from "./contract.ts";
import { limitsPlugin } from "./plugin.ts";

/** A reset waiting for a worker holding Pi's login `login` (its model provider's thing id); none most of the time. */
export const WaitingSpend = union([obj({ id: str(), login: str() }), nul()]);
export type WaitingSpend = Static<typeof WaitingSpend>;

/** For sessions' workers only (`server.ts`). Never a token: a worker asks Anthropic itself and reports the outcome. */
export const PiLogin = limitsPlugin.remote("pi-login", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { spend: WaitingSpend },
	methods: {
		/** Whether the caller should read provider `id` now: no worker did lately. */
		due: method(obj({ id: str({ max: 40 }) }), bool()),
		/** What it read, or with `error` why it couldn't. */
		report: method(ProviderUsage),
		/** Takes waiting spend `id`: its grant, for the first caller alone; `null` for any other, who must not spend. */
		takeSpend: method(obj({ id: str() }), union([str(), nul()])),
		/** How taken spend `id` ended: `error` when it was not spent. */
		endSpend: method(obj({ id: str(), error: opt(str()) })),
	},
});
