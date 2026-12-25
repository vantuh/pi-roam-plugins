// The Bash limits kind on the server: each thing's limits are one value of the plugin's keyed document, written by its
// `making` and by `configure`, gone with the thing. Pi's own (the seed) takes its fields from the config files
// (`policy.value`: `pi.json`'s `kinds["vantuh.bash-timeout.limits"].value`), and a lock there withholds Edit; every write
// of a field passes the lock check in its commit.

import { defineFacet, keyed, method, obj, opt } from "@earendil-works/pi-roam/v1";
import { type Applied, checkLocks, policySnapshot, thingServer } from "@earendil-works/pi-roam/v1/server";
import { BashLimitsId, BashLimitsKind, DEFAULT_LIMITS, IdleSeconds, LimitsValues, Minutes } from "./contract.ts";
import { bashTimeoutPlugin } from "./plugin.ts";

/** Each Bash limits thing's limits, by thing. */
const Values = bashTimeoutPlugin.document("limits", {
	schema: LimitsValues,
	version: 1,
	keyed: true,
	persist: true,
	initial: () => DEFAULT_LIMITS,
	// Two small fields: each write stores the whole value as a new base, so only the latest is kept.
	checkpointWhen: () => true,
});

/** The Bash limits things' values and their writes. Server code of this plugin only: it checks no caller. */
const LimitsStore = bashTimeoutPlugin.local("limits-store", {
	version: 1,
	params: {},
	members: {
		/** Thing `key`'s limits: `get` answers `undefined` until first written, `at` the defaults. */
		limits: keyed(LimitsValues),
		/** Writes the fields given of thing `limits`' values in one commit, refused there by a lock. Answers them then. */
		set: method(obj({ limits: BashLimitsId, minutes: opt(Minutes), idleSeconds: opt(IdleSeconds) }), LimitsValues),
		/** Removes thing `limits`' values. Safe to repeat. */
		clear: method(obj({ limits: BashLimitsId })),
	},
});

/** That `apply` wrote a field. */
const WRITTEN: Applied = { kind: "written" };

export default defineFacet((host) => {
	host.serve(LimitsStore, (_params, self) => {
		const limits = self.document(Values);
		const policy = policySnapshot(self);
		return {
			limits,
			set: ({ limits: thing, minutes, idleSeconds }, ctx) =>
				self.tx(async (tx) => {
					const draft = await tx.draft(limits, thing);
					const changes: { field: string; from: number; to: number }[] = [];
					if (minutes !== undefined) {
						changes.push({ field: "minutes", from: draft.minutes, to: minutes });
						draft.minutes = minutes;
					}
					if (idleSeconds !== undefined) {
						changes.push({ field: "idleSeconds", from: draft.idleSeconds, to: idleSeconds });
						draft.idleSeconds = idleSeconds;
					}
					if (changes.length > 0) tx.check(() => checkLocks(policy, BashLimitsKind.name, thing, changes, ctx));
					return { minutes: draft.minutes, idleSeconds: draft.idleSeconds };
				}, ctx),
			clear: async ({ limits: thing }, ctx) => {
				await limits.retire(thing, ctx);
				return null;
			},
		};
	});
	thingServer(host, BashLimitsKind, {
		implement: ({ thing, self }) => {
			const store = self.get(LimitsStore, {});
			// Pinned for this object: loaded before it goes live, kept while it lives.
			const value = store.limits.at(thing);
			return {
				minutes: () => self.derive([value], ([stored]) => stored.minutes),
				idleSeconds: () => self.derive([value], ([stored]) => stored.idleSeconds),
				configure: (change, ctx) => store.set({ limits: thing, ...change }, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			if (input.minutes === undefined && input.idleSeconds === undefined) return;
			await (await ctx.get(LimitsStore, {})).set({ limits: thing, ...input }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(LimitsStore, {})).clear({ limits: thing }, ctx);
		},
		policy: {
			value: {
				// The file's form is the stored one (whole numbers in range): nothing to convert.
				fields: { minutes: Minutes, idleSeconds: IdleSeconds },
				read: async (thing, ctx) =>
					(await (await ctx.get(LimitsStore, {})).limits.get(thing, ctx)) ?? DEFAULT_LIMITS,
				apply: async (thing, { minutes, idleSeconds }, ctx) => {
					if (minutes === undefined && idleSeconds === undefined) return {};
					await (await ctx.get(LimitsStore, {})).set({ limits: thing, minutes, idleSeconds }, ctx);
					return {
						...(minutes === undefined ? {} : { minutes: WRITTEN }),
						...(idleSeconds === undefined ? {} : { idleSeconds: WRITTEN }),
					};
				},
			},
			lock: { withholds: ["edit"] },
		},
	});
});
