// The plugin's texts: the chip's figure and its title.

import { speedPlugin } from "./plugin.ts";

const fixed = (rate: number) => (rate < 9.95 ? rate.toFixed(1) : String(Math.round(rate)));

export const messages = speedPlugin.messages({
	en: {
		figure: (rate: number) => `${fixed(rate)} tok/s`,
		title: (rate: number) =>
			`${rate.toFixed(1)} output tokens a second over the last answer, the wait for its first token included`,
	},
});
