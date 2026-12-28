// Who stands where among a level's sessions, and how the rows keep their places under a person's hand. Pure.

import type { EpochMs } from "@earendil-works/pi-roam/v1";

/** How a session stands, for its place in the list. */
export type Standing = "asks" | "failed" | "working" | "rests";

const RANK: Record<Standing, number> = { asks: 0, failed: 1, working: 2, rests: 3 };

/** How long a failure keeps its session up in the list: an older one is known, and left as it is. */
const FAILED_FOR = 86_400_000;

/** A session's standing: a question first, whatever else it does; then its status mark, a failure for a day. */
export function standingOf(
	asks: boolean,
	status: "failed" | "working" | "unread" | "idle",
	touchedAt: EpochMs,
	now: number,
): Standing {
	if (asks) return "asks";
	if (status === "working") return "working";
	return status === "failed" && now - touchedAt < FAILED_FOR ? "failed" : "rests";
}

/** `rows` by need; those alike keep their order (the rail's: the newest activity first). */
export function byNeed<R>(rows: readonly R[], standing: (row: R) => Standing): R[] {
	return rows.toSorted((a, b) => RANK[standing(a)] - RANK[standing(b)]);
}

/** `rows` where they stood in `before` (ids); one that is new since stands first. */
export function inPlace<R>(rows: readonly R[], before: readonly string[], idOf: (row: R) => string): R[] {
	const at = new Map(before.map((id, index) => [id, index]));
	const place = (row: R) => at.get(idOf(row)) ?? -1;
	return rows.toSorted((a, b) => place(a) - place(b));
}
