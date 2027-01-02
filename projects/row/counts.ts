// What goes on in each project, for its row in the sidebar and in the switcher: pure, over the two Selections' rows and
// the waiting requests.

import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Waiting } from "../waiting.ts";

/** The agents at work (subagents too), the requests waiting for the person, the sessions that failed or are unread. */
export type Counts = Readonly<Record<"working" | "waiting" | "failed" | "unread", number>>;

type Row = Pick<SelectionRow, "row" | "parent" | "attention" | "summary" | "marks">;

/**
 * Each project's counts, by its id, of what goes on anywhere below it, or with `own` only of what no project inside it
 * holds; a project where nothing goes on has none.
 */
export function countsOf(
	projects: readonly Pick<Row, "row" | "parent">[],
	sessions: readonly Row[],
	waiting: readonly Pick<Waiting, "workspace" | "session">[],
	own = false,
): ReadonlyMap<WorkspaceId, Counts> {
	const known = new Set<string>(projects.map(({ row }) => row));
	const parentOf = new Map<WorkspaceId, WorkspaceId>();
	for (const row of [...projects, ...sessions]) parentOf.set(row.row as WorkspaceId, row.parent);
	const counts = new Map<WorkspaceId, Record<keyof Counts, number>>();
	const add = (from: WorkspaceId, what: keyof Counts, count: number) => {
		// Up to Pi, whose own parent no row names; the bound only guards against a loop.
		for (let at: WorkspaceId | undefined = from, hops = 0; at !== undefined && hops < 64; hops += 1) {
			const here = counts.get(at) ?? { working: 0, waiting: 0, failed: 0, unread: 0 };
			here[what] += count;
			counts.set(at, here);
			at = own && known.has(at) ? undefined : parentOf.get(at);
		}
	};
	for (const session of sessions) {
		const status = markOf(session);
		if (status === "failed" || status === "unread") add(session.parent, status, 1);
		if (status !== "working") continue;
		const busy = session.summary?.busy;
		add(session.parent, "working", typeof busy === "number" ? Math.max(1, busy) : 1);
	}
	for (const { workspace, session } of waiting) {
		const place = session === undefined ? undefined : parentOf.get(session);
		add(place ?? workspace, "waiting", 1);
	}
	return counts;
}

/** How many questions wait in projects outside `root` (each counts what is below it). */
export function waitingElsewhere(
	projects: readonly Pick<Row, "row" | "parent">[],
	counts: ReadonlyMap<WorkspaceId, Counts>,
	root: WorkspaceId,
): number {
	const ids = new Set<string>(projects.map(({ row }) => row));
	if (!ids.has(root)) return 0;
	const waiting = (project: string) => counts.get(project as WorkspaceId)?.waiting ?? 0;
	const all = projects.filter(({ parent }) => !ids.has(parent)).reduce((sum, { row }) => sum + waiting(row), 0);
	return all - waiting(root);
}
