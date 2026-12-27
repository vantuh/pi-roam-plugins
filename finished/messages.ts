// The plugin's texts: the toast.

import { finishedPlugin } from "./plugin.ts";

export const messages = finishedPlugin.messages({
	en: {
		finished: "Finished",
		failed: "Stopped with an error",
		open: (name: string) => `Open ${name}`,
		dismiss: "Dismiss",
	},
});
