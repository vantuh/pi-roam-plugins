// A project's row in the coding rail: its two letters on a tile in its colour in the folder's place, and at its end
// what goes on anywhere below it. The rail gives a row's parts nothing but the row, so one hold for the page reads
// the lists (`ProjectsHold`) and each row takes its own from there.

import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, usePageView, useSelection } from "@earendil-works/pi-roam/v1/web";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { WaitingNumber } from "./asking.tsx";
import colors from "./colors.module.css";
import { AllProjects, AllSessions, type Color, colorsOf } from "./colors.ts";
import { type Counts, countsOf } from "./counts.ts";
import { lettersOf } from "./letters.ts";
import { messages } from "./messages.ts";
import styles from "./project-row.module.css";
import { useWaiting, type Waiting } from "./waiting.ts";
import { useWhole } from "./whole.ts";

/** The project's letters on its colour (grey until the projects are read), quieter where the page is in another one. */
export function ProjectTile({ row }: { readonly row: RailRow }) {
	const color = useSyncExternalStore(subscribe, () => read.colors.get(row.workspace));
	const page = usePageView();
	const here = page.kind === "app" && page.path.some(({ workspace }) => workspace === row.workspace);
	return (
		<span
			aria-hidden
			className={`${styles.tile} ${color === undefined ? "" : colors[color]}`}
			data-quiet={here ? undefined : ""}
			data-vantuh-project-color={color}
			data-vantuh-project-tile=""
		>
			{lettersOf(row.name)}
		</span>
	);
}

/** The lists belong to the page, not to a history entry. */
const SCREEN = { screen: "pi.page" } as const;

type Read = {
	readonly counts: ReadonlyMap<WorkspaceId, Counts>;
	readonly colors: ReadonlyMap<WorkspaceId, Color>;
	readonly waiting: readonly Waiting[];
};

let read: Read = { counts: new Map(), colors: new Map(), waiting: [] };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Reads every project and session below Pi, and the Inbox, for as long as the page lives; draws nothing. */
export function ProjectsHold() {
	const projects = useWhole(useSelection(AllProjects, { workspace: PI_WORKSPACE, ...SCREEN }));
	const sessions = useWhole(useSelection(AllSessions, { workspace: PI_WORKSPACE, ...SCREEN }));
	const waiting = useWaiting();
	const places = projects.kind === "ready" ? projects.rows : undefined;
	const colors = useMemo(() => places && colorsOf(places.map(({ row }) => row as WorkspaceId)), [places]);
	const counts = useMemo(
		() => (places && sessions.kind === "ready" ? countsOf(places, sessions.rows, waiting) : undefined),
		[places, sessions, waiting],
	);
	useEffect(() => {
		// A list on its way again keeps what was read.
		read = { counts: counts ?? read.counts, colors: colors ?? read.colors, waiting };
		for (const listener of listeners) listener();
	}, [counts, colors, waiting]);
	return null;
}

/** The waiting requests as `ProjectsHold` read them, so the page reads the Inbox once for its projects and sessions. */
export function useHeldWaiting(): readonly Waiting[] {
	return useSyncExternalStore(subscribe, () => read.waiting);
}

/**
 * The agents at work below the project and what waits for the person there; that something is unread only while the
 * project is folded (the stylesheet's rule): unfolded, its sessions' rows say so themselves. Nothing while all rests.
 */
export function ProjectCounts({ row }: { readonly row: RailRow }) {
	const { t } = useMessages(messages);
	const here = useSyncExternalStore(subscribe, () => read.counts.get(row.workspace));
	if (here === undefined) return null;
	return (
		<span className={styles.counts} data-vantuh-project-counts="">
			{here.working > 0 ? (
				<span className={styles.working} title={t("working", here.working)}>
					{here.working}
				</span>
			) : null}
			{here.waiting > 0 ? <WaitingNumber count={here.waiting} /> : null}
			{here.unread > 0 ? (
				<span className={styles.folded} title={t("unread", here.unread)}>
					<SessionMark status="unread" />
				</span>
			) : null}
		</span>
	);
}
