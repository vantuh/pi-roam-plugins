// The sessions anywhere in Pi, the newest first, shared by the server (serves the Selection) and the page (follows it).

import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { unreadPlugin } from "./plugin.ts";

export const NewestSessions = unreadPlugin.selection("newest", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
