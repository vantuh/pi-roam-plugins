// The plugin's texts people read: the colour menu and sheet, the colours' names, and the Projects dashboard.

import { projectsPlugin } from "./plugin.ts";

export const messages = projectsPlugin.messages({
	en: {
		menuItem: "Colour…",
		sheetTitle: "Colour",
		none: "None",
		red: "Red",
		peach: "Orange",
		yellow: "Yellow",
		green: "Green",
		teal: "Teal",
		blue: "Blue",
		mauve: "Purple",
		pink: "Pink",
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
		areas: "Areas",
		all: "All",
	},
});
