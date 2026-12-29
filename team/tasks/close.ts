// Ending a task without a landing: by its coordinator, by Main, by a person on the page, or as its session is archived.

import { invalid, type SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskId } from "../contract.ts";
import { messages } from "../messages.ts";
import { stopRun, takeBack } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";
import { type Call, named, teamOf } from "./caller.ts";
import type { At } from "./job.ts";

const CLOSABLE = ["starting", "working", "queued", "checking", "asking"] as const;

/** Ends the task of `row`; Main, in session `main`, hears `report`, unless that is empty. */
export async function close({ store, host, root }: At, row: TaskRow, report: string, main: SessionId): Promise<void> {
	const reports = report === "" ? [] : [{ id: reportId("concluded", row.task), session: main, text: report }];
	const set = { state: "closed" as const, detail: "", stopped: "", waitsFor: "" };
	const { done } = await store.patch({ task: row.task, from: [...CLOSABLE], set, reports }, root);
	if (done === 0)
		throw invalid("args", `team: "${row.title}" can't be ended now: it is ${row.state}`, {
			message: messages.message("tooLate"),
		});
	if (row.request !== "") await takeBack(row.session, row.request, host, root);
}

export async function conclude(call: Call, { task, note }: { task?: TaskId; note: string }): Promise<string> {
	const { row, byMain } = await named(call, task);
	const { main } = await teamOf(call);
	const text = `The task "${row.title}" was concluded without a landing. Its coordinator's words:\n\n${note}`;
	await close(call, row, byMain ? "" : text, main);
	if (byMain) await stopRun(row.session, call.root);
	return byMain
		? `"${row.title}" is ended. What it committed and didn't land stays on its git branch.`
		: "Concluded, and Main hears it. End your turn.";
}
