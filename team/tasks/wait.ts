// One task that waits for another. `waitFor` stores it when Main or the coordinator asks for it (the tool `wait`);
// `endWaits`, at each look of the engine, wakes the coordinator once the other task has landed or ended.

import { FINAL_STATES, type TaskId } from "../contract.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";
import { type AgentCall, refusedCall, requireTask, tasksOf } from "./caller.ts";
import type { JobContext } from "./job.ts";

/** Stores that a task waits for the task `other`. The coordinator then doesn't count as stopped. */
export async function waitFor(call: AgentCall, { task, other }: { task?: TaskId; other: TaskId }): Promise<string> {
	const { row } = await requireTask(call, task);
	const tasks = await tasksOf(call);
	const otherTask = tasks.find((each) => each.task === other);
	if (otherTask === undefined) throw refusedCall(`there is no task ${other}`);
	if (FINAL_STATES.includes(otherTask.state))
		return `"${otherTask.title}" is over (${otherTask.state}): there is nothing to wait for.`;
	// Follows the waits from the other task on. If they lead back to this one, neither would ever go on.
	for (let waiting: TaskRow | undefined = otherTask; waiting !== undefined; ) {
		if (waiting.task === row.task) throw refusedCall("the two would wait for each other");
		const next: string = waiting.waitsFor;
		waiting = tasks.find((each) => each.task === next);
	}
	const set = { waitsFor: other, stopped: "" };
	const { done } = await call.store.patch({ task: row.task, from: ["starting", "working"], set }, call.root);
	if (done === 0) throw refusedCall(`"${row.title}" is ${row.state}: it doesn't wait for anything of its own`);
	return `"${row.title}" waits for "${otherTask.title}" and is woken once that is over. End your turn.`;
}

/** Wakes each coordinator that waited for a task that is over now. */
export async function endWaits({ store, root }: JobContext, tasks: readonly TaskRow[]): Promise<void> {
	for (const { task, waitsFor, session, state } of tasks) {
		if (waitsFor === "" || state !== "working") continue;
		const other = tasks.find((each) => each.task === waitsFor);
		if (other !== undefined && !FINAL_STATES.includes(other.state)) continue;
		const ending = other?.state === "landed" ? `landed on ${other.target}` : "won't land";
		const text = `You waited for the task "${other?.title ?? "?"}": it ${ending}. Go on with yours${other?.state === "landed" ? `; merge ${other.target} into your branch if you build on it` : ""}.`;
		await store.patch(
			{
				task,
				from: ["working"],
				set: { waitsFor: "" },
				reports: [{ id: reportId("waited", task, waitsFor), session, text }],
			},
			root,
		);
	}
}
