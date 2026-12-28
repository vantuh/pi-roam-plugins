// The plugin's texts: the number on a session's row.

import { attentionPlugin } from "./plugin.ts";

export const messages = attentionPlugin.messages({
	en: {
		waits: (count: number) => (count === 1 ? "Waits for you" : `${count} questions wait for you`),
	},
});
