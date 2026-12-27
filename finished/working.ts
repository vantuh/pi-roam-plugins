// The sessions anywhere in Pi whose agent works now, shared by the server (serves the Selection) and the page (follows
// it). A row leaves the list as its session stops working: that is a finished run, or one that failed when the session is
// among the failed ones then.

import { attention } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { finishedPlugin } from "./plugin.ts";

export const WorkingSessions = finishedPlugin.selection("working", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: attention("working"),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The sessions anywhere in Pi whose last run failed, the newest first. */
export const FailedSessions = finishedPlugin.selection("failed", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: attention("failed"),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
