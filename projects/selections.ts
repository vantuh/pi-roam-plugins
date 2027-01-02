// The lists of projects and sessions, served by the server and read by the page (`lists.ts`).

import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { projectsPlugin } from "./plugin.ts";

/** Every project anywhere below a workspace the person is present in, by name. */
export const AllProjects = projectsPlugin.selection("all", {
	kinds: [Project],
	depth: "below",
	sort: [{ by: "name", dir: "asc" }],
});

/** Every session anywhere below a workspace the person is present in, the newest first. */
export const AllSessions = projectsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
