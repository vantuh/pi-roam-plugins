// The plugin's texts people see: the Bash limits kind's title, ticks and Settings rows.

import { bashTimeoutPlugin } from "./plugin.ts";

export const messages = bashTimeoutPlugin.messages({
	en: {
		kindTitle: "Bash limits",
		hiddenLine: "Disabled here: agents' bash commands here and below run without these limits.",
		tickRead: "See the limits",
		tickUse: "Run bash under the limits",
		tickEdit: "Change the limits",
		note: "Two timers on every bash command an agent runs, its subagents' and its scripts' too. The agent is told which one ended a command and what it printed until then.",
		minutes: "Longest command",
		minutesLine: "A command still running then is killed. A shorter timeout the agent asks for itself stays.",
		idle: "Longest silence",
		idleLine: "A command that prints nothing on either stream for this long counts as stuck and is killed.",
		minutesValue: (minutes: number) => (minutes === 1 ? "1 minute" : `${minutes} minutes`),
		secondsValue: (seconds: number) =>
			seconds % 60 !== 0 ? `${seconds} seconds` : seconds === 60 ? "1 minute" : `${seconds / 60} minutes`,
	},
});
