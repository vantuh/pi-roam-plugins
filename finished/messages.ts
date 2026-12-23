// The plugin's texts: the toast.

import { finishedPlugin } from "./plugin.ts";

export const messages = finishedPlugin.messages({
	en: {
		finished: "Finished",
		open: (name: string) => `Open ${name}`,
		dismiss: "Dismiss",
	},
});
