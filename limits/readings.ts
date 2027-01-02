// Each provider's last reading, with the time it was made, and when it may be asked again. In the server's memory alone:
// after a restart a page shows what it kept itself (`page/kept.ts`) until there is a new one.

import { PROVIDERS, type ProviderUsage } from "./contract.ts";

const EVERY_MS = 4 * 60_000;

export function readings(now: () => number = Date.now) {
	const asked = new Map<string, number>();
	const last = new Map<string, ProviderUsage>();
	return {
		/** Whether to ask provider `id` now: not within `every` ms of the last time. Who is told so has to ask. */
		due(id: string, every = EVERY_MS): boolean {
			if (now() - (asked.get(id) ?? Number.NEGATIVE_INFINITY) < every) return false;
			asked.set(id, now());
			return true;
		},
		/** A reading of now. One that failed leaves the last figures, and their time, with the reason. */
		put(reading: ProviderUsage): void {
			const { id, error } = reading;
			const before = last.get(id);
			if (error === undefined) last.set(id, { ...reading, at: now() });
			else if (before?.at === undefined) last.set(id, reading);
			else last.set(id, { ...before, error: `${error}, showing the last reading` });
		},
		/** Provider `id` isn't there any more. */
		drop: (id: string) => void last.delete(id),
		all: (): ProviderUsage[] => PROVIDERS.flatMap(({ id }) => last.get(id) ?? []),
	};
}
