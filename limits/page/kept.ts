// The newest readings and the newest answer's provider, kept in the page's storage for both looks: they stand there at
// once, after a reload, in a new session and while the server has none yet.

import { PROVIDERS, type ProviderUsage } from "../contract.ts";

const KEPT = "vantuh.limits.kept";
type Kept = { providers?: readonly ProviderUsage[]; provider?: string };

export function kept(): Kept {
	try {
		return JSON.parse(localStorage.getItem(KEPT) ?? "{}") as Kept;
	} catch {
		return {};
	}
}

export function keep(change: Kept): void {
	try {
		localStorage.setItem(KEPT, JSON.stringify({ ...kept(), ...change }));
	} catch {
		// No storage (private mode, full): the page just waits for its read.
	}
}

/** Figures older than this tell nothing, and their login may be gone. */
const WEEK_MS = 7 * 24 * 60 * 60_000;

const tooOld = ({ at }: ProviderUsage, now: number) => at !== undefined && now - at >= WEEK_MS;

/**
 * The server's `answer`, with the figures `before` where it has none: it forgets them when it restarts, and only a
 * running session brings new ones. Kiro it asks itself, so without an answer that one is gone.
 */
export function withKept(
	answer: readonly ProviderUsage[],
	before: readonly ProviderUsage[],
	now: number,
): ProviderUsage[] {
	return PROVIDERS.flatMap(({ id }) => {
		const read = answer.find((each) => each.id === id && !tooOld(each, now));
		const old = before.find((each) => each.id === id && each.at !== undefined && !tooOld(each, now));
		if (read?.at !== undefined || old === undefined || (read === undefined && id === "kiro")) return read ?? [];
		return read === undefined ? old : { ...old, error: read.error };
	});
}
