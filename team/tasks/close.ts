// Ending a task without a landing: by its coordinator, by Main, by a person on the page, or as its session is archived.

import { invalid, type Reference, type SessionId } from "@earendil-works/pi-roam/v1";
import { messages } from "../messages.ts";
import { type Host, type Root, takeBack } from "../sessions/sessions.ts";
import { reportId, type TaskRow, type TeamStore } from "../store/store.ts";

const CLOSABLE = ["starting", "working", "queued", "checking", "asking"] as const;

/** Ends the task of `row`; Main, in session `main`, hears `report`, unless that is empty. */
export async function close(
	{ store, host, root }: { readonly store: Reference<typeof TeamStore>; readonly host: Host; readonly root: Root },
	row: TaskRow,
	report: string,
	main: SessionId,
): Promise<void> {
	const reports = report === "" ? [] : [{ id: reportId("concluded", row.task), session: main, text: report }];
	const set = { state: "closed" as const, detail: "", stopped: "", waitsFor: "" };
	const { done } = await store.patch({ task: row.task, from: [...CLOSABLE], set, reports }, root);
	if (done === 0)
		throw invalid("args", `team: "${row.title}" can't be ended now: it is ${row.state}`, {
			message: messages.message("tooLate"),
		});
	if (row.request !== "") await takeBack(row.session, row.request, host, root);
}
