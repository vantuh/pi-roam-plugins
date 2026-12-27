// Anthropic's windows as sessions' workers read them with Pi Roam's own login: the first source. pi's sign-in on this
// machine is read only while there is no fresh report (no session runs, or Pi has no such login).

import type { ProviderUsage, UsageResult } from "./contract.ts";

const DUE_MS = 4 * 60_000;
/** Longer than two reports are apart (a worker looks once a minute): older means that no worker reads. */
const FRESH_MS = 10 * 60_000;
const ID = "anthropic";

export function piLoginReading(now: () => number = Date.now) {
	let asked = Number.NEGATIVE_INFINITY;
	let reported: (ProviderUsage & { readonly at: number }) | undefined;
	const fresh = () => reported !== undefined && now() - reported.at < FRESH_MS;
	return {
		/** Whether a worker should read now; the one told so is the only one for a while. */
		due(): boolean {
			if (now() - asked < DUE_MS) return false;
			asked = now();
			return true;
		},
		report(reading: ProviderUsage): void {
			if (reading.id === ID) reported = { ...reading, at: now() };
		},
		/** The providers whose sign-in on this machine needn't be read now. */
		skip: (): readonly string[] => (fresh() ? [ID] : []),
		/** `result` with Anthropic's best reading: a fresh report, else pi's sign-in's, else the last report. */
		over(result: UsageResult): UsageResult {
			const own = result.providers.find(({ id }) => id === ID);
			if (!fresh() && own !== undefined && own.error === undefined) return result;
			const shown =
				reported ??
				(own === undefined
					? undefined
					: { ...own, error: `Read with Pi's login once a session runs. ${own.error}` });
			if (shown === undefined) return result;
			return { ...result, providers: [shown, ...result.providers.filter(({ id }) => id !== ID)] };
		},
	};
}
