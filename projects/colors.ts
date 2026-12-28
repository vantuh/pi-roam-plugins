// The projects' lists, shared by the server (serves the Selections) and the page, and each project's own colour. The
// colour is nobody's choice and stored nowhere: it follows from the projects' ids, which carry the time they were made,
// so it is the same on every device (after Ultimate's `hues.ts`, MIT, https://github.com/HazAT/ultimate).

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { projectsPlugin } from "./plugin.ts";

/**
 * Six that are told apart, each far from the one before it (`colors.module.css`). None is a state's: not the red of a
 * failure, the amber of what waits for you, the blue of what is unread or the mauve of an agent at work.
 */
export const COLORS = ["sky", "peach", "teal", "pink", "lime", "lavender"] as const;

export type Color = (typeof COLORS)[number];

/**
 * The colour of each of `projects`, every one the reader sees. Older ones choose first, so a new one changes nobody's;
 * each takes the colour its id names, or the next one that fewer have: no two are alike before the seventh.
 */
export function colorsOf(projects: readonly WorkspaceId[]): ReadonlyMap<WorkspaceId, Color> {
	const taken = COLORS.map(() => 0);
	const colors = new Map<WorkspaceId, Color>();
	for (const project of projects.toSorted()) {
		const least = Math.min(...taken);
		let at = hashOf(project) % COLORS.length;
		while (taken[at] !== least) at = (at + 1) % COLORS.length;
		taken[at]! += 1;
		colors.set(project, COLORS[at]!);
	}
	return colors;
}

/** A number of 32 bits that is always the same for `text`. */
function hashOf(text: string): number {
	let hash = 0;
	for (const char of text) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) | 0;
	return hash >>> 0;
}

/** Every project anywhere below a workspace the person is present in, by name: the dashboard's cards. */
export const AllProjects = projectsPlugin.selection("all", {
	kinds: [Project],
	depth: "below",
	sort: [{ by: "name", dir: "asc" }],
});

/** Every session anywhere below a workspace the person is present in, the newest first: the dashboard's area counts. */
export const AllSessions = projectsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
