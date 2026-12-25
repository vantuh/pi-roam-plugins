// The project's colour and the projects' list, shared by the server (serves the mark and the Selection) and the page.
// The colour is a person's own text mark on a project's row (`vantuh.projects.color`), one of `COLORS`; the fallback
// "" (no colour) is stored as no mark.

import { str } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { projectsPlugin } from "./plugin.ts";

/** The colours, in the order the picker lists them (the tags plugin's Catppuccin set). */
export const COLORS = ["red", "peach", "yellow", "green", "teal", "blue", "mauve", "pink"] as const;

export type Color = (typeof COLORS)[number];

/** The colour the person gave a project; "" none. */
export const ColorMark = projectsPlugin.mark("color", str({ max: 16, pattern: `^(${COLORS.join("|")})?$` }), "");

/** `value` as a colour, or `undefined` for none or one this version doesn't know. */
export function colorOf(value: unknown): Color | undefined {
	return (COLORS as readonly unknown[]).includes(value) ? (value as Color) : undefined;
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
