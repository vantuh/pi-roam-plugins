// What the projects put on the page: a project's row in the sidebar (`row/`), the current project's name above the rows
// with the sidebar kept to it (`switcher/`), the number on a session that waits (`asking.tsx`), and the dashboard with its
// Home tile (`dashboard/`).

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { appView, command, FolderIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { askingRail } from "./asking.tsx";
import { Dashboard } from "./dashboard/dashboard.tsx";
import { ProjectsTile } from "./dashboard/home-tile.tsx";
import { ProjectsHold, useHeldWaiting } from "./lists.ts";
import { messages } from "./messages.ts";
import { ProjectsApp, projectsPlugin } from "./plugin.ts";
import { ProjectCounts, ProjectTile } from "./row/project-row.tsx";
import { SwitchProject, SwitchProjectHold } from "./switcher/command.tsx";
import { NoSwitcher, ProjectRail } from "./switcher/rail.tsx";
import { ProjectSwitcher } from "./switcher/switcher.tsx";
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
