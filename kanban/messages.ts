// The plugin's texts people see: the kind's title, its ticks, the board's columns and controls.

import { kanbanPlugin } from "./plugin.ts";

export const messages = kanbanPlugin.messages({
	en: {
		kindTitle: "Board",
		view: "Board",
		tickRead: "Read",
		tickWrite: "Write",
		todo: "To do",
		doing: "In progress",
		review: "Review",
		done: "Done",
		newTask: "New task",
		title: "Title",
		description: "Description",
		save: "Save",
		cancel: "Cancel",
		add: "Add",
		remove: "Delete",
		close: "Close",
		status: "Status",
		empty: "No tasks",
		noDescription: "No description",
		changedMeanwhile:
			"The description changed meanwhile (an agent may have edited it). Your text is kept here: save again to replace it.",
		tooLarge: "The description would be larger than 64 KiB.",
		titleNeeded: "A task needs a title.",
		notFound: "This task is gone.",
	},
});
