// A task that can't go on before another is over. `waitFor` records it, as Main or the coordinator asks; `endWaits`, at
// each look of `engine.ts`, wakes the coordinator once the other task landed or ended.

import { OVER, type TaskId } from "../contract.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";
import { type Call, named, refused, tasksOf } from "./caller.ts";
import type { At } from "./job.ts";

export async function waitFor(call: Call, { task, other }: { task?: TaskId; other: TaskId }): Promise<string> {
	const { row } = await named(call, task);
	const tasks = await tasksOf(call);
	const target = tasks.find((each) => each.task === other);
	if (target === undefined) throw refused(`there is no task ${other}`);
	if (OVER.includes(target.state)) return `"${target.title}" is over (${target.state}): there is nothing to wait for.`;
	for (let at: TaskRow | undefined = target; at !== undefined; ) {
		if (at.task === row.task) throw refused("the two would wait for each other");
		const next: string = at.waitsFor;
		at = tasks.find((each) => each.task === next);
	}
	const set = { waitsFor: other, stopped: "" };
	const { done } = await call.store.patch({ task: row.task, from: ["starting", "working"], set }, call.root);
	if (done === 0) throw refused(`"${row.title}" is ${row.state}: it doesn't wait for anything of its own`);
	return `"${row.title}" waits for "${target.title}" and is woken once that is over. End your turn.`;
}

/** Wakes the coordinators that waited for a task that is over. */
export async function endWaits({ store, root }: At, tasks: readonly TaskRow[]): Promise<void> {
	for (const { task, waitsFor, session, state } of tasks) {
		if (waitsFor === "" || state !== "working") continue;
		const other = tasks.find((each) => each.task === waitsFor);
		if (other !== undefined && !OVER.includes(other.state)) continue;
		const became = other?.state === "landed" ? `landed on ${other.target}` : "won't land";
		const text = `You waited for the task "${other?.title ?? "?"}": it ${became}. Go on with yours${other?.state === "landed" ? `; merge ${other.target} into your branch if you build on it` : ""}.`;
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
