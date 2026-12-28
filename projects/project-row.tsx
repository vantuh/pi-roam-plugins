// A project's row in the coding rail: its two letters on a tile in its colour in the folder's place. The colour
// depends on every project, and the rail gives a row's parts nothing but the row, so one hold for the page reads them
// (`ProjectsHold`) and each row takes its own from there.

import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { usePageView, useSelection } from "@earendil-works/pi-roam/v1/web";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import colors from "./colors.module.css";
import { AllProjects, type Color, colorsOf } from "./colors.ts";
import { lettersOf } from "./letters.ts";
import styles from "./project-row.module.css";
import { useWhole } from "./whole.ts";

/** The project's letters on its colour (grey until the projects are read), quieter where the page is in another one. */
export function ProjectTile({ row }: { readonly row: RailRow }) {
	const color = useSyncExternalStore(subscribe, () => shown.get(row.workspace));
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

/** The list belongs to the page, not to a history entry. */
const SCREEN = { screen: "pi.page" } as const;

let shown: ReadonlyMap<WorkspaceId, Color> = new Map();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Reads every project below Pi for as long as the page lives; draws nothing. */
export function ProjectsHold() {
	const projects = useWhole(useSelection(AllProjects, { workspace: PI_WORKSPACE, ...SCREEN }));
	const places = projects.kind === "ready" ? projects.rows : undefined;
	const colors = useMemo(() => places && colorsOf(places.map(({ row }) => row as WorkspaceId)), [places]);
	useEffect(() => {
		// A list on its way again keeps what was read.
		if (colors === undefined) return;
		shown = colors;
		for (const listener of listeners) listener();
	}, [colors]);
	return null;
}
