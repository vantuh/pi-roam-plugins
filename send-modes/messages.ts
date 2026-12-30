// The plugin's texts: the three modes, each with its line, the menu's name, and how an Interrupt goes.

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
		stopping: "Stopping…",
		stoppingLine: "Your message goes once the run has stopped",
		notStopped: (why: string) => `Couldn't stop the run, so your message wasn't sent: ${why}`,
		changed: "The run stopped, but your message changed meanwhile, so it wasn't sent.",
	},
});
