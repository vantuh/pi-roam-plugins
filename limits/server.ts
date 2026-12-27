// `Limits {}` on the server, for the Pi's owners. Anthropic's windows come first from Pi Roam's own login: a session's
// worker reads them and reports them here (`PiLogin`, `worker.ts`). The rest, and Anthropic's while no worker reported
// lately, come from this machine's own sign-ins: pi's (`~/.pi/agent`,
// resolved by pi-ai with the provider Pi Roam's providers plugin loads, so an expired OAuth token is refreshed as pi
// does and written back under pi's lock: `pi-auth.ts`) and kiro-cli's.
// A reading is kept four minutes (a page reads every five), and a fresh read is skipped while the last is under 30 s
// old. A provider that fails keeps its last good reading with the reason; one that answered 429 is left alone five
// minutes.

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
import { admitOwner, createModels, defaultProviderAuthContext } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { ModelProviderTypes } from "@earendil-works/pi-roam/v1/server/providers";
import { GRANT_ID, Limits, LimitsLook, type ProviderUsage, type UsageResult } from "./contract.ts";
import { PiLogin, WaitingSpend } from "./own.ts";
import { PiAuthFile, signInProblem } from "./pi-auth.ts";
import { piLoginReading } from "./pi-login.ts";
import { limitsPlugin } from "./plugin.ts";
import { collect, PROVIDERS, type ResolveAuth, spendAnthropicReset } from "./readers.ts";
import { spendDesk } from "./spends.ts";

const CACHE_MS = 4 * 60_000;
const MIN_FRESH_MS = 30_000;
const BACKOFF_MS = 5 * 60_000;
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
	const piLogin = piLoginReading();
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
				due: async () => piLogin.due(),
				report: async (reading) => {
					piLogin.report(reading);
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
	host.serve(
		Limits,
		(_params, _principal, _admitted, self) => {
			const types = self.registry(ModelProviderTypes);
			const spends = self.get(Spends, {});
			// pi-ai over pi's sign-ins, each provider loaded at its first use.
			const models = createModels({ credentials: new PiAuthFile(), authContext: defaultProviderAuthContext() });
			const loaded = new Set<string>();
			const resolveAuth: ResolveAuth = async (provider, signal) => {
				if (!loaded.has(provider)) {
					const type = [...types.value.values()].find((item) => item.value.providerType === provider);
					if (type === undefined) return undefined;
					models.setProvider(await type.value.load());
					loaded.add(provider);
				}
				try {
					return (await models.getAuth(provider, { signal }))?.auth;
				} catch (error) {
					throw signInProblem(error);
				}
			};
			const keep = keeper();
			let cache: UsageResult | undefined;
			let inflight: Promise<UsageResult> | undefined;
			// Bumped by a spend: a reading already running then is stale.
			let generation = 0;
			const load = (): Promise<UsageResult> => {
				const started = generation;
				inflight ??= keep((skip) =>
					collect(resolveAuth, AbortSignal.timeout(READ_TIMEOUT_MS), [...skip, ...piLogin.skip()]),
				)
					.then((providers) => {
						const result = { providers, at: Date.now() };
						if (started === generation) cache = result;
						return result;
					})
					.finally(() => {
						inflight = undefined;
					});
				return inflight;
			};
			return {
				read: async ({ fresh }) => {
					const age = cache === undefined ? Number.POSITIVE_INFINITY : Date.now() - cache.at;
					if (cache !== undefined && age < (fresh === true ? MIN_FRESH_MS : CACHE_MS)) return piLogin.over(cache);
					return piLogin.over(await load());
				},
				spendReset: async ({ grant, login }, ctx) => {
					if (!GRANT_ID.test(grant)) throw invalid("args", "limits: not a reset grant id");
					if (login !== undefined) return spends.spend({ login, grant }, ctx);
					try {
						await spendAnthropicReset(resolveAuth, AbortSignal.timeout(READ_TIMEOUT_MS), grant);
					} catch (error) {
						throw invalid("args", `limits: ${error instanceof Error ? error.message : String(error)}`);
					} finally {
						// Spent or not, the limits and the grants on screen may have changed: read again.
						cache = undefined;
						inflight = undefined;
						generation += 1;
					}
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);
});

/**
 * Remembers each provider's last good reading: one that fails keeps showing it, with the reason; one that answered
 * 429 isn't asked again for a while.
 */
function keeper(now: () => number = Date.now) {
	const good = new Map<string, ProviderUsage>();
	const failure = new Map<string, string>();
	const until = new Map<string, number>();
	return async (read: (skip: readonly string[]) => Promise<ProviderUsage[]>): Promise<ProviderUsage[]> => {
		const backedOff = PROVIDERS.filter((each) => (until.get(each.id) ?? 0) > now()).map((each) => each.id);
		const fresh = await read(backedOff);
		for (const reading of fresh) {
			if (reading.error === undefined) {
				good.set(reading.id, reading);
				failure.delete(reading.id);
			} else {
				failure.set(reading.id, reading.error);
				if (reading.error === "HTTP 429") until.set(reading.id, now() + BACKOFF_MS);
			}
		}
		const out: ProviderUsage[] = [];
		for (const { id, name } of PROVIDERS) {
			const reading = fresh.find((each) => each.id === id);
			const last = good.get(id);
			const error = failure.get(id);
			if (reading !== undefined && reading.error === undefined) out.push(reading);
			else if (reading !== undefined || backedOff.includes(id)) {
				const reason = error === "HTTP 429" ? "Rate limited (HTTP 429)" : (error ?? "Unavailable");
				out.push(
					last === undefined
						? { id, name, buckets: [], error: reason }
						: { ...last, error: `${reason}, showing the last reading` },
				);
			}
		}
		return out;
	};
}
