// The projects and sessions below Pi, and what is made of them: read once for the page (`ProjectsHold`), taken from
// here by the rail's rows, which are given nothing but the row, by the switcher and by the dashboard.

import { PI_WORKSPACE, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { usePageSlot, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { type Color, colorsOf } from "./row/colors.ts";
import { type Counts, countsOf } from "./row/counts.ts";
import { AllProjects, AllSessions } from "./selections.ts";
import { SilentSessions, withoutStatus } from "./silent.ts";
import { useWaiting, type Waiting } from "./waiting.ts";
import { useWhole } from "./whole.ts";

/** The lists belong to the page, not to a history entry. */
const SCREEN = { screen: "pi.page" } as const;

type Lists = {
	/** By name; none until they are read. */
	readonly projects: readonly SelectionRow[] | undefined;
	/** The sessions; those that are silent (`silent.ts`) without their status. */
	readonly rows: readonly SelectionRow[] | undefined;
	/** Each session's place. */
	readonly sessions: ReadonlyMap<WorkspaceId, WorkspaceId> | undefined;
	/** What goes on anywhere below each project. */
	readonly counts: ReadonlyMap<WorkspaceId, Counts>;
	/** Without what goes on in the projects inside it. */
	readonly own: ReadonlyMap<WorkspaceId, Counts>;
	readonly colors: ReadonlyMap<WorkspaceId, Color>;
	readonly waiting: readonly Waiting[];
	/** Why the projects or the sessions can't be read, as long as that is so. */
	readonly error: string | undefined;
};

let read: Lists = {
	projects: undefined,
	rows: undefined,
	sessions: undefined,
	counts: new Map(),
	own: new Map(),
	colors: new Map(),
	waiting: [],
	error: undefined,
};
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useLists(): Lists {
	return useSyncExternalStore(subscribe, () => read);
}

/** What goes on anywhere below project `workspace`, or with `own` in no project inside it, if anything does. */
export function useCounts(workspace: WorkspaceId, own: boolean): Counts | undefined {
	return useSyncExternalStore(subscribe, () => (own ? read.own : read.counts).get(workspace));
}

/** Project `workspace`'s colour, once the projects are read. */
export function useColor(workspace: WorkspaceId): Color | undefined {
	return useSyncExternalStore(subscribe, () => read.colors.get(workspace));
}

/** The waiting requests as `ProjectsHold` read them, so the page reads the Inbox once for its projects and sessions. */
export function useHeldWaiting(): readonly Waiting[] {
	return useSyncExternalStore(subscribe, () => read.waiting);
}

/** Reads every project and session below Pi, and the Inbox, for as long as the page lives; draws nothing. */
export function ProjectsHold() {
	const projects = useWhole(useSelection(AllProjects, { workspace: PI_WORKSPACE, ...SCREEN }));
	const sessions = useWhole(useSelection(AllSessions, { workspace: PI_WORKSPACE, ...SCREEN }));
	const waiting = useWaiting();
	const places = projects.kind === "ready" ? projects.rows : undefined;
	const listed = sessions.kind === "ready" ? sessions.rows : undefined;
	const [silent] = usePageSlot(SilentSessions);
	const rows = useMemo(() => {
		const ids = new Set<string>(silent);
		return listed?.map((row) => (ids.has(row.row) ? withoutStatus(row) : row));
	}, [listed, silent]);
	const colors = useMemo(() => places && colorsOf(places.map(({ row }) => row as WorkspaceId)), [places]);
	const parents = useMemo(() => rows && new Map(rows.map(({ row, parent }) => [row as WorkspaceId, parent])), [rows]);
	const counts = useMemo(() => places && rows && countsOf(places, rows, waiting), [places, rows, waiting]);
	const own = useMemo(() => places && rows && countsOf(places, rows, waiting, true), [places, rows, waiting]);
	const failed = [projects, sessions].find((hold) => hold.kind === "failed");
	const error = failed?.kind === "failed" ? failed.error : undefined;
	useEffect(() => {
		// A list on its way again keeps what was read.
		read = {
			projects: places ?? read.projects,
			rows: rows ?? read.rows,
			sessions: parents ?? read.sessions,
			counts: counts ?? read.counts,
			own: own ?? read.own,
			colors: colors ?? read.colors,
			waiting,
			error,
		};
		for (const listener of listeners) listener();
	}, [places, rows, parents, counts, own, colors, waiting, error]);
	return null;
}
