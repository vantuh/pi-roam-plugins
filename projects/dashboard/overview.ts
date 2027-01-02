// What the dashboard shows and where: the projects something goes on in as cards, with those sessions; the others quietly
// below. Pure, over the two Selections' rows and the waiting requests.

import type { EpochMs, SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { markOf, type SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { pathsOf } from "../switcher/search.ts";
import type { Waiting } from "../waiting.ts";

type Row = Pick<SelectionRow, "row" | "parent" | "name" | "touchedAt" | "attention" | "summary" | "marks">;

/** A session, and what its signs say: `waiting` of its questions, and its status. */
export type Session = {
	readonly id: WorkspaceId;
	readonly row: Row;
	readonly status: SessionStatus;
	readonly waiting: number;
};

/** A project, or Global (`name` undefined): the place of the sessions that lie in no project. */
export type Place = {
	readonly id: WorkspaceId;
	readonly name: string | undefined;
	/** The names of the projects it lies in, "work / OPD", if any. */
	readonly path: string | undefined;
	/** When something last happened right in it. */
	readonly at: EpochMs;
	/** Its sessions something goes on in, those that need the person first. */
	readonly busy: readonly Session[];
	/** The questions there that none of its sessions asks. */
	readonly waiting: number;
};

/** What stands where: each card with its sessions' rows, then the quiet projects. */
export type Layout = {
	readonly cards: readonly { readonly place: WorkspaceId; readonly sessions: readonly WorkspaceId[] }[];
	readonly quiet: readonly WorkspaceId[];
};

export type Overview = {
	readonly places: ReadonlyMap<WorkspaceId, Place>;
	readonly sessions: ReadonlyMap<WorkspaceId, Session>;
	/** Everything's signs together: the questions, then the sessions with each mark. */
	readonly counts: Readonly<Record<"waiting" | "failed" | "working" | "unread", number>>;
	readonly layout: Layout;
};

const RANK: Record<SessionStatus, number> = { failed: 1, working: 2, unread: 3, idle: 4 };

const rankOf = ({ waiting, status }: Pick<Session, "waiting" | "status">) => (waiting > 0 ? 0 : RANK[status]);

/** What lies in no project the reader is in counts at `pi`, Pi's own place. */
export function overviewOf(
	pi: WorkspaceId,
	projects: readonly Row[],
	rows: readonly Row[],
	requests: readonly Pick<Waiting, "workspace" | "session">[],
): Overview {
	const known = new Map(projects.map((project) => [project.row as WorkspaceId, project]));
	const paths = pathsOf(projects);
	const listed = new Set(rows.map(({ row }) => row as WorkspaceId));
	const placeOf = (id: WorkspaceId) => (known.has(id) ? id : pi);
	const asked = new Map<WorkspaceId, number>();
	for (const { workspace, session } of requests) {
		const asker = session !== undefined && listed.has(session) ? session : placeOf(workspace);
		asked.set(asker, (asked.get(asker) ?? 0) + 1);
	}
	const sessions = new Map<WorkspaceId, Session>();
	const within = new Map<WorkspaceId, Session[]>();
	for (const row of rows) {
		const id = row.row as WorkspaceId;
		const session = { id, row, status: markOf(row), waiting: asked.get(id) ?? 0 };
		sessions.set(id, session);
		const place = placeOf(row.parent);
		within.set(place, [...(within.get(place) ?? []), session]);
	}
	const places = new Map<WorkspaceId, Place>();
	for (const id of [...known.keys(), pi]) {
		const project = known.get(id);
		const here = (within.get(id) ?? []).toSorted((a, b) => b.row.touchedAt - a.row.touchedAt);
		places.set(id, {
			id,
			name: project?.name,
			path: paths.get(id),
			at: here[0]?.row.touchedAt ?? project?.touchedAt ?? (0 as EpochMs),
			busy: here.filter((session) => rankOf(session) < RANK.idle).toSorted((a, b) => rankOf(a) - rankOf(b)),
			waiting: asked.get(id) ?? 0,
		});
	}
	const holders = new Set(projects.map(({ parent }) => parent));
	const newest = [...places.values()].sort((a, b) => b.at - a.at);
	const need = ({ waiting, busy }: Place) => (waiting > 0 ? 0 : busy[0] === undefined ? RANK.idle : rankOf(busy[0]));
	const all = [...sessions.values()];
	const marked = (status: SessionStatus) =>
		// The number stands in place of a mark, but beside a failed one's.
		all.filter((session) => session.status === status && (session.waiting === 0 || status === "failed")).length;
	return {
		places,
		sessions,
		counts: {
			waiting: requests.length,
			failed: marked("failed"),
			working: marked("working"),
			unread: marked("unread"),
		},
		layout: {
			cards: newest
				.filter((place) => need(place) < RANK.idle)
				.sort((a, b) => need(a) - need(b))
				.map(({ id, busy }) => ({ place: id, sessions: busy.map((session) => session.id) })),
			quiet: newest
				.filter((place) => need(place) === RANK.idle && known.has(place.id))
				// One that only holds others is but a name beside theirs.
				.filter(({ id }) => within.has(id) || !holders.has(id))
				.map(({ id }) => id),
		},
	};
}

/** `before` as it still can be shown `now`: everything in its place, and what is new at the end. */
export function keptLayout(before: Layout, now: Overview): Layout {
	const cards = before.cards
		.filter(({ place }) => now.places.has(place))
		.map(({ place, sessions }) => ({ place, sessions: sessions.filter((session) => now.sessions.has(session)) }));
	const quiet = before.quiet.filter((place) => now.places.has(place));
	const placed = new Set([...cards.map(({ place }) => place), ...quiet]);
	const others = [...now.layout.cards.map(({ place }) => place), ...now.layout.quiet];
	return { cards, quiet: [...quiet, ...others.filter((place) => !placed.has(place))] };
}

/** What goes on in `place` that no row of `shown` says: how many questions, else the mark that comes first. */
export function restOf({ busy, waiting }: Place, shown: readonly WorkspaceId[]): Pick<Session, "waiting" | "status"> {
	const others = busy.filter(({ id }) => !shown.includes(id));
	return {
		waiting: others.reduce((sum, session) => sum + session.waiting, waiting),
		status: others.map(({ status }) => status).sort((a, b) => RANK[a] - RANK[b])[0] ?? "idle",
	};
}
