// The plugin's texts: its two commands' titles, and its hidden side entry's (never shown: the entry never opens).

import { panesAsTabsPlugin } from "./plugin.ts";

export const messages = panesAsTabsPlugin.messages({
	en: { title: "Panes as tabs", terminal: "Terminal (new if none)", changes: "Open changes" },
	uk: { title: "Панелі як вкладки", terminal: "Термінал (новий, якщо немає)", changes: "Відкрити зміни" },
});
