// The newest reading and provider, kept in the page's storage: shared by the composer's meter and the rail's rings.

import type { UsageResult } from "./contract.ts";

/**
 * The newest reading and the newest answer's provider, kept in the page's storage: a new session's meter (no answer
 * yet, its first read under way) shows them at once instead of the icon, and a reload keeps them too.
 */
const KEPT = "vantuh.limits.kept";
type Kept = { result?: UsageResult; provider?: string };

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
		// No storage (private mode, full): the meter just waits for its read, as before.
	}
}
