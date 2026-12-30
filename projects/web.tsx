// The projects on the page: a project's row in the coding rail (its letters in its colour and its counts:
// `project-row.tsx`, the rail's row look for the project kind), the project's name above the rows with the rail kept to
// it (`switcher.tsx`, `current.tsx`), and the dashboard with its Home tile.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { appView, command, FolderIcon, homePath, pageHold, useMessages } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
import { askingRail } from "./asking.tsx";
import { ProjectRail } from "./current.tsx";
import { Dashboard } from "./dashboard.tsx";
import { ProjectsHold, useHeldWaiting } from "./lists.ts";
import { messages } from "./messages.ts";
import { ProjectsApp, projectsPlugin } from "./plugin.ts";
import { ProjectCounts, ProjectTile } from "./project-row.tsx";
import { NoSwitcher, ProjectSwitcher, SwitchProject, SwitchProjectHold } from "./switcher.tsx";
import { guarded, wrapPart } from "./wrap.tsx";

export default defineFacet((host, self) => {
	self.contribute(CodingRailRows, [
		{
			kind: Project.name,
			icon: guarded("projects: tile", ProjectTile, () => <FolderIcon />),
			mark: guarded("projects: counts", ProjectCounts),
		},
	]);
	// Below Search (order 2).
	self.contribute(CodingRailSections, [
		{
			slot: "header",
			part: projectsPlugin.id("switcher"),
			order: 3,
			component: guarded("projects: switcher", ProjectSwitcher, NoSwitcher),
		},
	]);
	// The number on a session's row while it waits for the person. Before the rail's: it replaces the view for both, as the
	// first by name, and the other way round both would for a moment, which Pi Roam reports as a conflict.
	wrapPart(host, projectsPlugin.id("asking"), RailView, askingRail(useHeldWaiting));
	wrapPart(host, projectsPlugin.id("rail"), RailView, ProjectRail);
	pageHold(self, ProjectsHold);
	command(self, SwitchProject);
	pageHold(self, SwitchProjectHold);
	appView(self, { id: ProjectsApp, title: messages.message("app"), icon: FolderIcon, component: Dashboard });
	homePart(self, {
		slot: "tile",
		part: projectsPlugin.id("tile"),
		component: guarded("projects: Home tile", ProjectsTile),
	});
	self.contribute(Translations, messages.translations);
});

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
