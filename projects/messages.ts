// The plugin's texts people read: the Projects dashboard, the project switcher and the rail's counts, and what stands in
// for a part of any of our plugins that failed.

import { projectsPlugin } from "./plugin.ts";

export const messages = projectsPlugin.messages({
	en: {
		app: "Projects",
		loading: "Loading…",
		working: (count: number) => `${count} working`,
		waiting: (count: number) => `${count} waiting for you`,
		failed: (count: number) => `${count} failed`,
		unread: (count: number) => `${count} unread`,
		quiet: "Nothing going on",
		waits: (count: number) => (count === 1 ? "waits for you" : "wait for you"),
		quietProjects: "Quiet",
		global: "Global",
		noProjects: "No projects yet",
		more: (count: number) => `+${count} more`,
		less: "Show less",
		allProjects: "All projects",
		switchProject: "Switch project…",
		search: "Search projects",
		inside: (path: string) => `in ${path}`,
		nothingFound: "Nothing found",
		waitingElsewhere: (count: number) => `${count} waiting for you in other projects`,
		stopped: "This part stopped because of an error. Open it again, or load the page again.",
	},
});
