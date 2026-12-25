// The plugin's texts people see: the kind's title, its ticks, the view's rows and the statuses and priorities.

import { tasksPlugin } from "./plugin.ts";

export const messages = tasksPlugin.messages({
	en: {
		kindTitle: "Task",
		view: "Task",
		tickRead: "Read",
		tickWrite: "Write",
		status: "Status",
		priority: "Priority",
		description: "Description",
		todo: "To do",
		research: "Research",
		doing: "In progress",
		done: "Done",
		highest: "Highest",
		high: "High",
		medium: "Medium",
		low: "Low",
		lowest: "Lowest",
		tooLarge: "The description would be larger than 256 KiB.",
	},
});
