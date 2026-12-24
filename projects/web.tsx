// The project colours on the page: a project row's folder icon in the coding rail takes the person's colour (the
// rail's row look for the project kind), and "Colour…" in its menu opens the colour sheet (a modal route over the page,
// the project and its colour in its address).

import { Modal } from "@earendil-works/elanor-react";
import { defineFacet, MyMarks, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	appView,
	ErrorLine,
	FolderIcon,
	homePath,
	type RouteShape,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections, type RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { type ModalRouteProps, modalRouteView, openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useLayoutEffect } from "react";
import { AreaSwitch } from "./areas.tsx";
import styles from "./colors.module.css";
import { COLORS, type Color, ColorMark, colorOf } from "./colors.ts";
import { Dashboard } from "./dashboard.tsx";
import { messages } from "./messages.ts";
import { ProjectsApp, projectsPlugin } from "./plugin.ts";

/** The colour sheet over the page: `?modal=vantuh.projects.pick/<project>[/<colour>]`. */
const PickModalRoute = projectsPlugin.modalRoute("pick");

/** What the sheet's address holds: the project, and its colour when the menu opened it. */
type Picked = { readonly project: WorkspaceId; readonly color: Color | undefined };

const pickedRoute: RouteShape<Picked> = {
	parse: (segments) => {
		const [project, color] = segments;
		// Read back from the address (a trust boundary): a project id and a known colour only.
		if (project === undefined || project === "") return undefined;
		return { value: { project: project as WorkspaceId, color: colorOf(color) }, inner: [] };
	},
	format: (value) => (value.color === undefined ? [value.project] : [value.project, value.color]),
};

export default defineFacet((_host, self) => {
	self.contribute(CodingRailRows, [
		{
			kind: Project.name,
			icon: ProjectIcon,
			actions: [
				{
					id: projectsPlugin.id("menu"),
					title: messages.message("menuItem"),
					icon: PaletteIcon,
					order: 75,
					appliesTo: (row) => row.kind === "workspace" && row.presence.kind === "present",
					run: async (row) => {
						if (row.kind !== "workspace") return;
						openModalRoute(PickModalRoute, pickedRoute.format({ project: row.workspace, color: rowColor(row) }));
					},
				},
			],
		},
	]);
	// The areas switch: below Search (order 2).
	self.contribute(CodingRailSections, [
		{ slot: "header", part: projectsPlugin.id("areas"), order: 3, component: AreaSwitch },
	]);
	modalRouteView(self, { id: PickModalRoute, component: PickSheet, route: pickedRoute });
	appView(self, { id: ProjectsApp, title: messages.message("app"), icon: FolderIcon, component: Dashboard });
	homePart(self, { slot: "tile", part: projectsPlugin.id("tile"), component: ProjectsTile });
	self.contribute(Translations, messages.translations);
});

/** The colour the reader gave a row: its mark, where the row is present. */
function rowColor(row: RailRow): Color | undefined {
	if (row.kind !== "workspace" || row.presence.kind !== "present") return undefined;
	return colorOf(row.presence.marks[ColorMark.name]);
}

/** A project's icon in the rail: the folder, in the reader's colour where they gave one. */
function ProjectIcon({ row }: { readonly row: RailRow }) {
	const color = rowColor(row);
	if (color === undefined) return <FolderIcon />;
	return (
		<span className={`${styles.tinted} ${styles[color]}`} data-vantuh-project-color={color}>
			<FolderIcon />
		</span>
	);
}

const NO_READ = [] as const;

/**
 * The colour picker: a small modal with a row of swatches, None first, the project's own ringed; a swatch saves and
 * closes (Escape or the backdrop closes it unchanged). Each swatch is named by its colour for assistive tech and a
 * tooltip.
 */
function PickSheet({ route, close }: ModalRouteProps<Picked>) {
	const { t } = useMessages(messages);
	const { project, color: current } = route.value;
	const marks = useHeld(MyMarks, {}, NO_READ);
	const action = useAction();
	const ready = marks.kind === "ready";
	const choose = (color: Color | undefined) => {
		if (marks.kind !== "ready") return;
		const set = marks.held.plain.set;
		void action
			.run((ctx) => set({ workspace: project, row: project, mark: ColorMark.name, value: color ?? "" }, ctx))
			.then((result) => {
				if (result.kind === "done") close();
			});
	};
	return (
		<Modal.Root
			onOpenChange={(open) => {
				if (!open) close();
			}}
			open
		>
			<Modal.Portal>
				<Modal.Backdrop variant="blur" />
				<Modal.Viewport>
					<Modal.Popup className={styles.picker} data-vantuh-project-picker="">
						<Modal.Title className={styles.pickerTitle}>{t("sheetTitle")}</Modal.Title>
						<div className={styles.swatches}>
							<button
								aria-label={t("none")}
								aria-pressed={current === undefined}
								className={`${styles.swatch} ${styles.empty}`}
								disabled={!ready}
								onClick={() => choose(undefined)}
								title={t("none")}
								type="button"
							/>
							{COLORS.map((color) => (
								<button
									aria-label={t(color)}
									aria-pressed={current === color}
									className={`${styles.swatch} ${styles[color]}`}
									data-vantuh-project-color={color}
									disabled={!ready}
									key={color}
									onClick={() => choose(color)}
									title={t(color)}
									type="button"
								/>
							))}
						</div>
						<ErrorLine text={action.error} />
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

/** Home's tile beside Coding: four project squares in the logo's colours, opening the dashboard. */
const PROJECTS_GLYPH: PixelGlyph = {
	columns: 5,
	cells: [
		[0, 0, "coral"],
		[0, 1, "coral"],
		[1, 0, "coral"],
		[1, 1, "coral"],
		[0, 3, "yellow"],
		[0, 4, "yellow"],
		[1, 3, "yellow"],
		[1, 4, "yellow"],
		[3, 0, "blue"],
		[3, 1, "blue"],
		[4, 0, "blue"],
		[4, 1, "blue"],
		[3, 3, "cyan"],
		[3, 4, "cyan"],
		[4, 3, "cyan"],
		[4, 4, "cyan"],
	],
};

/** Tells Home its tile before the page paints, so the tile is there with the page. */
function ProjectsTile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const title = t("app");
	useLayoutEffect(() => {
		onTile({ title, glyph: PROJECTS_GLYPH, path: homePath([], ProjectsApp) });
	}, [onTile, title]);
	return null;
}

/*! @license Apache-2.0
 * Google Material Symbols' "palette", as Elanor's icons draw it. Apache-2.0.
 */
function PaletteIcon() {
	return (
		<svg
			aria-hidden="true"
			fill="currentColor"
			focusable="false"
			height={20}
			viewBox="0 -960 960 960"
			width={20}
			xmlns="http://www.w3.org/2000/svg"
		>
			<path d="M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 32.5-156t88-127Q256-817 330-848.5T488-880q80 0 151 27.5t124.5 76q53.5 48.5 85 115T880-518q0 115-70 176.5T640-280h-74q-9 0-12.5 5t-3.5 11q0 12 15 34.5t15 51.5q0 50-27.5 74T480-80Zm0-400Zm-220 40q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm120-160q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm200 0q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm120 160q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17ZM480-160q9 0 14.5-5t5.5-13q0-14-15-33t-15-57q0-42 29-67t71-25h70q66 0 113-38.5T800-518q0-121-92.5-201.5T488-800q-136 0-232 93t-96 227q0 133 93.5 226.5T480-160Z" />
		</svg>
	);
}
