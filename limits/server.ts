// `Limits {}` on the server, for the Pi's owners: every provider's newest reading (`readings.ts`). Anthropic and OpenCode
// Go are read by the sessions' workers with Pi's own logins and reported here (`PiLogin`, `worker.ts`): the server gets
// no login. Kiro is asked here, through kiro-cli.

import {
	allow,
	constant,
	defineFacet,
	deny,
	invalid,
	method,
	nul,
	obj,
	opt,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { GRANT_ID, Limits, LimitsLook } from "./contract.ts";
import { PiLogin, WaitingSpend } from "./own.ts";
import { limitsPlugin } from "./plugin.ts";
import { readKiro, tried } from "./readers.ts";
import { readings } from "./readings.ts";
import { spendDesk } from "./spends.ts";

const MIN_FRESH_MS = 30_000;
const READ_TIMEOUT_MS = 30_000;

/** The one desk between the owners' clicks and the sessions' workers (`spends.ts`). */
const Spends = limitsPlugin.local("spends", {
	version: 1,
	params: {},
	members: {
		waiting: WaitingSpend,
		spend: method(obj({ login: str(), grant: str() })),
		take: method(obj({ id: str() }), union([str(), nul()])),
		end: method(obj({ id: str(), error: opt(str()) })),
	},
});

export default defineFacet((host, self) => {
	// The person's pick of where the limits show: stored only once declared here.
	self.contribute(Preferences, [LimitsLook]);
	const latest = readings();
	host.serve(Spends, (_params, self) => {
		const waiting = self.writable<WaitingSpend>(null);
		const desk = spendDesk((next) => waiting.set(next));
		return {
			waiting: self.derive([waiting], ([now]) => now),
			spend: async ({ login, grant }) => {
				await desk.spend(login, grant).catch((error: Error) => {
					throw invalid("args", `limits: ${error.message}`);
				});
				return null;
			},
			take: async ({ id }) => desk.take(id),
			end: async ({ id, error }) => {
				desk.end(id, error);
				return null;
			},
		};
	});
	host.serve(
		PiLogin,
		(_params, _principal, _admitted, self) => {
			const spends = self.get(Spends, {});
			return {
				spend: spends.waiting,
				due: async ({ id }) => latest.due(id),
				report: async (reading) => {
					latest.put(reading);
					return null;
				},
				takeSpend: (args, ctx) => spends.take(args, ctx),
				endSpend: (args, ctx) => spends.end(args, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "worker" ? allow({}) : deny("limits: a session's worker only")),
		},
	);
	// Kiro's reading under way, or done.
	let asking: Promise<void> = Promise.resolve();
	const askKiro = async () => {
		const reading = await tried("kiro", () => readKiro(AbortSignal.timeout(READ_TIMEOUT_MS)));
		if (reading === undefined) latest.drop("kiro");
		else latest.put(reading);
	};
	host.serve(
		Limits,
		(_params, _principal, _admitted, self) => {
			const spends = self.get(Spends, {});
			return {
				read: async ({ fresh }) => {
					if (latest.due("kiro", fresh === true ? MIN_FRESH_MS : undefined)) asking = askKiro();
					await asking;
					return { providers: latest.all() };
				},
				spendReset: ({ grant, login }, ctx) => {
					if (!GRANT_ID.test(grant)) throw invalid("args", "limits: not a reset grant id");
					return spends.spend({ login, grant }, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
});
