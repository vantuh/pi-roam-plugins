// The plugin's texts people read: the Projects dashboard, the project switcher and the rail's counts.

import { projectsPlugin } from "./plugin.ts";

export const messages = projectsPlugin.messages({
	en: {
		app: "Projects",
		title: "Areas",
		loading: "Loading…",
		folders: (count: number) => (count === 1 ? "1 folder" : `${count} folders`),
		sessions: (count: number) => (count === 1 ? "1 session" : `${count} sessions`),
		terminals: (count: number) => (count === 1 ? "1 terminal" : `${count} terminals`),
		working: (count: number) => `${count} working`,
		waiting: (count: number) => `${count} waiting for you`,
		failed: (count: number) => `${count} failed`,
		unread: (count: number) => `${count} unread`,
		quiet: "Nothing going on",
		all: "All",
		allProjects: "All projects",
		switchProject: "Switch project…",
		search: "Search projects",
		nothingFound: "Nothing found",
		waitingElsewhere: (count: number) => `${count} waiting for you in other projects`,
	},
});
