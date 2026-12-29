// The plugin's texts people see: its tools kind's title and rows in Settings.

import { webSearchPlugin } from "./plugin.ts";

export const messages = webSearchPlugin.messages({
	en: {
		kindTitle: "Web search",
		toolsNote:
			"Agents search the web (DuckDuckGo, or Exa when that one refuses or is asked too much; no account needed) and read web pages. Searches are spaced out and cached so the search sites don't block this Pi.",
		toolsHidden: "Disabled here: agents here and below can't search the web or open web pages.",
		toolSearch: "Search the web",
		toolFetch: "Open web pages",
		toolFetchLine: "The page's site sees the request, from the machine Pi runs on.",
	},
});
