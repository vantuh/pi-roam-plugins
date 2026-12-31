// The plugin's texts: the names of the row, of its pictures and of the viewer's buttons.

import { picturesPlugin } from "./plugin.ts";

export const messages = picturesPlugin.messages({
	en: {
		row: "Pictures the agent looked at",
		pictureOf: (at: number, count: number) => `Picture ${at} of ${count}`,
		countOf: (at: number, count: number) => `${at} of ${count}`,
		all: (count: number) => `Show all ${count} pictures`,
		failed: "This picture couldn't be loaded. Close it and open it again.",
		close: "Close",
		previous: "Previous picture",
		next: "Next picture",
	},
});
