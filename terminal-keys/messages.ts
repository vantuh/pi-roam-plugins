// The plugin's texts: the command's title.

import { terminalKeysPlugin } from "./plugin.ts";

export const messages = terminalKeysPlugin.messages({
	en: { terminal: "Terminal (new if none)" },
	uk: { terminal: "Термінал (новий, якщо немає)" },
});
