// `Limits {}` on the server: every provider's usage windows, for the Pi's owners. Tokens stay on the server: the page
// gets only shares and reset times. Data only: every facet imports it.

import {
	arr,
	bool,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

/** One rate-limit window: the share of its limit used (0 to 100) and, when the provider says, when it resets. */
export const Bucket = obj({
	label: str(),
	pct: num(),
	/** Epoch ms. */
	resetsAt: union([num(), nul()]),
});
export type Bucket = Static<typeof Bucket>;

/** One Anthropic limit-reset grant: a pack of resets that refill the limits it names. */
export const ResetGrant = obj({
	id: str(),
	label: str(),
	left: num(),
	total: num(),
	endsAt: union([num(), nul()]),
	usable: bool(),
	reason: union([str(), nul()]),
});
export type ResetGrant = Static<typeof ResetGrant>;

/** The providers read, in the order they are shown. */
export const PROVIDERS = [
	{ id: "anthropic", name: "Anthropic" },
	{ id: "opencode-go", name: "OpenCode Go" },
	{ id: "kiro", name: "Kiro" },
] as const;
export type ProviderKey = (typeof PROVIDERS)[number]["id"];

/** A provider's windows; `error` when it could not be read, then with its last figures, when there are any. */
export const ProviderUsage = obj({
	/** One of `PROVIDERS`. */
	id: str(),
	name: str(),
	buckets: arr(Bucket),
	/** Only a provider granting resets (Anthropic) has the list, empty when there are none. */
	resets: opt(arr(ResetGrant)),
	error: opt(str()),
	/** When its figures were read; none where they never were. */
	at: opt(num()),
	/** The Pi login it was read with (its model provider's thing id); none for Kiro's, which is kiro-cli's. */
	login: opt(str()),
});
export type ProviderUsage = Static<typeof ProviderUsage>;

export const UsageResult = obj({ providers: arr(ProviderUsage) });
export type UsageResult = Static<typeof UsageResult>;

/** Claude Code's own check on a grant id before it claims one. */
export const GRANT_ID = /^[a-z0-9_-]{1,40}$/;

export const Limits = limitsPlugin.remote("limits", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	// Owners only (`admitOwner`): the limits are the machine's accounts'.
	admission: obj({}),
	state: {},
	methods: {
		/**
		 * Every provider's newest reading. Asks Kiro when its last one is over four minutes old, with `fresh` when it is
		 * over 30 s; the others are read by the sessions' workers alone (`worker.ts`).
		 */
		read: method(obj({ fresh: opt(bool()) }), UsageResult),
		/**
		 * Spends one reset of Anthropic grant `grant` with the sign-in it was read with (`login`: `ProviderUsage`'s), so
		 * never another account's. Irreversible: the page asks first.
		 */
		spendReset: method(obj({ grant: str({ min: 1, max: 40, pattern: "^[a-z0-9_-]+$" }), login: str({ max: 200 }) })),
	},
});

/** Pi's provider id (an answer's `provider`) → the id of the reader that serves it. */
const READERS: Readonly<Record<string, string>> = {
	anthropic: "anthropic",
	"opencode-go": "opencode-go",
	"kiro-acp": "kiro",
};

export function readerFor(provider: string | undefined): string | undefined {
	return provider === undefined ? undefined : READERS[provider];
}

/** Where the limits show: rings at the rail's foot, or a meter in the composer's footer. */
export const Look = oneOf("rail", "composer");
export type Look = Static<typeof Look>;

/** The person's pick of where the limits show. */
export const LimitsLook = limitsPlugin.preference("look", { version: 1, schema: Look, default: "rail" });
