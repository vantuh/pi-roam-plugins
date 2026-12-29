// Ending a task without a landing: by its coordinator, by Main, by a person on the Team page, or because its session
// was archived.

import { invalid, type SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskId } from "../contract.ts";
import { messages } from "../messages.ts";
import { stopRun, withdrawQuestion } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";
import { type AgentCall, requireTask, teamOf } from "./caller.ts";
import type { JobContext } from "./job.ts";

/** Every state before the lander moves the target. From `approved` on it is too late. */
const CLOSABLE_STATES = ["starting", "working", "queued", "checking", "asking"] as const;

/** Ends the task of `row`. Main, whose session is `main`, is told `report`; an empty one tells it nothing. */
export async function closeTask(
	{ store, host, root }: JobContext,
	row: TaskRow,
	report: string,
	main: SessionId,
): Promise<void> {
	const reports = report === "" ? [] : [{ id: reportId("concluded", row.task), session: main, text: report }];
	const set = { state: "closed" as const, detail: "", stopped: "", waitsFor: "" };
	const { done } = await store.patch({ task: row.task, from: [...CLOSABLE_STATES], set, reports }, root);
	if (done === 0)
		throw invalid("args", `team: "${row.title}" can't be ended now: it is ${row.state}`, {
			message: messages.message("tooLate"),
		});
	if (row.request !== "") await withdrawQuestion(row.session, row.request, host, root);
}

/**
 * What the tool `conclude` calls. Main can end any task, and its coordinator is stopped then; a coordinator ends its
 * own, and Main is told its `note`.
 */
export async function conclude(call: AgentCall, { task, note }: { task?: TaskId; note: string }): Promise<string> {
	const { row, byMain } = await requireTask(call, task);
	const { main } = await teamOf(call);
	const text = `The task "${row.title}" was concluded without a landing. Its coordinator's words:\n\n${note}`;
	await closeTask(call, row, byMain ? "" : text, main);
	if (byMain) await stopRun(row.session, call.root);
	return byMain
		? `"${row.title}" is ended. What it committed and didn't land stays on its git branch.`
		: "Concluded, and Main hears it. End your turn.";
}
