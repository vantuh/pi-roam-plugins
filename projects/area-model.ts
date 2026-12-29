// The picked area and the coding rail's model kept to it. The coding app draws its rail from Pi; ours hands its view a
// model whose root is the area, so the tree, Pinned, Archive and New keep to it. Nothing is written to any place (no
// Opens with), so with this plugin off the rail is Pi Roam's own again. Also used by `../attention`, whose rail stands in
// the place of ours.

import { type ChildRow, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { plugin, usePageSlot, usePageView } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import { projectsPlugin } from "./plugin.ts";

export const webPlugin = plugin("vantuh.projects");

/** The switch's section in the rail: where it is missing, this plugin is off. */
export const AREAS_PART = projectsPlugin.id("areas");

/** The switch's value for the whole tree. */
export const ALL = "all";

/** The area the person picked, or All, per person on this device. */
const Picked = webPlugin.pageSlot<string>("area", {
	initial: ALL,
	stored: { version: 1, schema: str({ max: 64 }) },
});

/** The picked area (or All) and its change. */
export function usePickedArea() {
	return usePageSlot(Picked);
}

/** The area that goes last, whatever its name sorts as. */
const LAST = /obsidian/i;

/** The areas among Pi's `children`: the projects the person is let in on, in the level's order, Obsidian last. */
export function areasOf(children: readonly ChildRow[]): ChildRow[] {
	return children
		.filter((child) => child.kind === Project.name && child.presence.kind === "present")
		.sort((a, b) => Number(LAST.test(a.name)) - Number(LAST.test(b.name)));
}

/** What the page shows right below Pi, if anything. */
function useTop() {
	const page = usePageView();
	return page.kind === "app" ? page.path[1] : undefined;
}

/** The area the page is in. */
export function usePageArea(): WorkspaceId | undefined {
	const top = useTop();
	return top?.kind === Project.name ? top.workspace : undefined;
}

/**
 * `model` kept to the picked area: the page's own while it is in one, so the shown session is never out of the rail;
 * the whole tree for All, on a page of Global's (a session right below Pi), once the area is gone, and with this
 * plugin off.
 */
export function useAreaModel(model: RailModel): RailModel {
	const [picked] = usePickedArea();
	const top = useTop();
	const pageArea = usePageArea();
	const pi = model.rootPath[0];
	const level = model.source.useLevel(pi, pi === undefined ? [] : [pi]);
	const on = model.sections.some(({ part }) => part === AREAS_PART);
	const wanted = picked === ALL ? undefined : top === undefined ? (picked as WorkspaceId) : pageArea;
	const gone =
		level.kind === "ready" && !areasOf(level.value.children ?? []).some((area) => area.workspace === wanted);
	const area = gone ? undefined : wanted;
	return useMemo(() => {
		if (!on || pi === undefined || model.root === (area ?? pi)) return model;
		return { ...model, root: area ?? pi, rootPath: area === undefined ? [pi] : [pi, area] };
	}, [model, on, pi, area]);
}
