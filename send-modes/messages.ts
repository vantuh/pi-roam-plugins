// The plugin's texts: the three modes, each with its line, and the menu's name.

import { sendModesPlugin } from "./plugin.ts";

export const messages = sendModesPlugin.messages({
	en: {
		steer: "Steer",
		steerLine: "Read after the current step",
		followUp: "Queue",
		followUpLine: "Read when this run ends",
		interrupt: "Interrupt",
		interruptLine: "Stop the run now, then send",
		how: "How to send",
	},
});
