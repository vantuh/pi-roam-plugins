// The Bash limits kind (`vantuh.bash-timeout.limits`): the longest a bash command of the agents may run (`minutes`)
// and stay silent (`idleSeconds`) at and below its place. One per place (`override`); the nearest held with Use
// decides, none held (a place that disabled it) or no Use: no limits. Pi's own is seeded, and `pi.json`'s
// `kinds["vantuh.bash-timeout.limits"].value` sets its fields (a lock there withholds Edit). Changed with Edit: people at
// Editor, agents only at Admin (it changes what agents may do). Data only: every facet imports it.

import { admin, editor, type IdOf, int, method, obj, opt, type Static, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { bashTimeoutPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The longest a command may run, in whole minutes, before the place says otherwise. */
export const DEFAULT_MINUTES = 10;

/** The longest a command may print nothing, in seconds, before the place says otherwise. */
export const DEFAULT_IDLE_SECONDS = 120;

/** The longest a command may run, in whole minutes. */
export const Minutes = int({ min: 1, max: 120 });

/** The longest a command may print nothing, in seconds. */
export const IdleSeconds = int({ min: 10, max: 3600 });

/** The limits: both timers. */
export const LimitsValues = obj({ minutes: Minutes, idleSeconds: IdleSeconds });

/** The limits (see `LimitsValues`). */
export type Limits = Static<typeof LimitsValues>;

/** The limits of a thing never changed. */
export const DEFAULT_LIMITS: Limits = { minutes: DEFAULT_MINUTES, idleSeconds: DEFAULT_IDLE_SECONDS };

/** A change of the limits: each field given replaces its own, each left out is kept. A make hands over the same. */
export const LimitsChange = obj({ minutes: opt(Minutes), idleSeconds: opt(IdleSeconds) });

/** The Bash limits: Read shows them, Use gives them to agents, Edit changes them (`configure`). */
export const BashLimitsKind = bashTimeoutPlugin.thing("limits", {
	version: 1,
	// Override here: people at Editor make one nearer, agents only at Admin (it changes what agents may do).
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { minutes: int(), idleSeconds: int() },
	methods: {
		// The fields given changed in one commit, the others kept. Answers the limits then.
		configure: method(LimitsChange, LimitsValues),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["minutes", "idleSeconds"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		// An editing tick gives the reading one.
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "configure"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: LimitsChange,
	seed: { name: "Bash limits", input: {} },
});

/** A Bash limits thing's id. */
export type BashLimitsId = IdOf<typeof BashLimitsKind>;

/** A Bash limits thing's id as a schema. */
export const BashLimitsId = str<BashLimitsId>();
