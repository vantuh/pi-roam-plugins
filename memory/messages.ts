// The words people see. What agents read is in `section.ts` and beside each tool.

import { formatTime } from "@earendil-works/pi-roam/v1";
import { memoryPlugin } from "./plugin.ts";

const DAY_AND_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export const messages = memoryPlugin.messages({
	en: {
		kindTitle: "Memory",
		view: "Memory",
		tickRead: "Read",
		tickEdit: "Forget notes",
		tickWork: "Remember",
		empty: "Nothing yet. Tell an agent here “Remember: …”.",
		emptyFor: (name: string) => `Nothing yet. Tell ${name} “Remember: …”.`,
		changedAt: (at: number) => `Changed ${formatTime(at, DAY_AND_TIME)}`,
		copyNote: "Copy as Markdown",
		copyAll: "Copy all as Markdown",
		copied: "Copied",
		forget: "Forget",
		projectOnly: "A memory belongs to a project.",
	},
});
