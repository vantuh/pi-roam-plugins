// Taking submitted tasks to the lander, one after the other: checked, a task goes on to the question to a person, and after
// their yes onto its target. What doesn't pass goes back to its coordinator with the reason. The git work itself is
// `../landing/lander.ts`.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskState } from "../contract.ts";
import { dropRef } from "../landing/git.ts";
import { check, isRefusal, keptRef, move, type Refusal } from "../landing/lander.ts";
import { reportId } from "../store/store.ts";
import type { TaskPatch, TaskRow, TeamRow } from "../store/tables.ts";
import { type At, MANY, withRepository } from "./job.ts";

export const LANDERS: TaskState[] = ["approved", "queued", "checking"];

/** Takes the tasks of a team to the lander, one after the other: what a person agreed to first. */
export async function land(at: At, team: TeamRow["team"]): Promise<void> {
	const { store, root } = at;
	for (;;) {
		const now = (await store.teams.one.page({ team }, 1, root)).items[0];
		if (now === undefined) return;
		const tasks = (await store.tasks.ofTeam.page({ team }, MANY, root)).items;
		const next = LANDERS.flatMap((state) =>
			tasks.filter((task) => task.state === state).sort((a, b) => a.changedAt - b.changedAt),
		)[0];
		if (next === undefined) return;
		// Its own repository, though the project's settings name another one by now.
		const own = { ...now, settings: { ...now.settings, folder: next.folder } };
		try {
			await withRepository("land", next.folder, root, (common) => landOne(at, own, next, common));
		} catch (error) {
			if (root.abortSignal?.aborted) throw error;
			// Nothing that is tried again by itself: its coordinator hears it, and the next one's turn comes.
			const reason = error instanceof Error ? error.message : String(error);
			await refuse(at, next, { reason, output: "" });
		}
	}
}

/** Gives a submission back to its coordinator with the reason. */
async function refuse({ store, root }: At, row: TaskRow, { reason, output }: Refusal): Promise<void> {
	const text = `Your submission did not land on ${row.target}: ${reason}.${output && `\n\n${output}`}`;
	await store.patch(
		{
			task: row.task,
			from: LANDERS,
			set: { state: "working", detail: reason, merged: "", mergedOn: "" },
			reports: [{ id: reportId("refused", row.task, `${row.commit}${Date.now()}`), session: row.session, text }],
		},
		root,
	);
}

async function landOne(at: At, team: TeamRow, row: TaskRow, common: string): Promise<void> {
	const { store, root } = at;
	const { task, title, target } = row;
	const agreed = row.state === "approved";
	const patch = (set: TaskPatch, reports: { id: string; session: SessionId; text: string }[] = []) =>
		store.patch({ task, from: LANDERS, set, reports }, root);
	if (agreed) {
		const moved = await move(team, row, common);
		if (moved === "landed") {
			await dropRef(team.settings.folder, keptRef(task));
			const note = row.note === "" ? "" : `\n\nOnly for you, from its coordinator: ${row.note}`;
			await patch({ state: "landed", landed: row.merged, detail: "" }, [
				{
					id: reportId("landed", task),
					session: team.main,
					text: `The task "${title}" landed on ${target} as ${row.merged.slice(0, 10)}, with a person's yes.\n\nWhat they were told:\n${row.summary}${note}`,
				},
			]);
			return;
		}
		if (moved !== "behind") return refuse(at, row, moved);
	}
	const checked = await check(
		team,
		row,
		common,
		// What a person agreed to stays agreed to, though it is checked again on what landed since.
		(detail) => patch({ detail, ...(!agreed && { state: "checking" as const }) }),
		root.abortSignal,
	);
	if (isRefusal(checked)) return refuse(at, row, checked);
	const { merged, on: mergedOn } = checked;
	await patch({ merged, mergedOn, detail: "", ...(!agreed && { state: "asking" as const, request: "" }) });
}
