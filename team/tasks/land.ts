// Taking submitted tasks through the lander, one after the other. A task that passes its checks goes on to the question
// to a person (`ask-to-land.ts`); after their yes it comes back here and its target is moved. A task that doesn't pass
// goes back to its coordinator with the reason. The work in git itself is in `../landing/lander.ts`.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskState } from "../contract.ts";
import { deleteRef } from "../landing/git.ts";
import { checkedCommitRef, isProblem, mergeAndCheck, moveTarget, type Problem } from "../landing/lander.ts";
import { reportId } from "../store/store.ts";
import type { TaskPatch, TaskRow, TeamRow } from "../store/tables.ts";
import { type JobContext, MAX_ROWS, withRepository } from "./job.ts";

/**
 * The states in which it is the lander's turn, in the order in which it takes them: first tasks a person has said yes
 * to, then the submitted ones. A task is only found in `checking` when a restart cut its checks off; they begin again
 * after the others.
 */
export const LANDING_STATES: TaskState[] = ["approved", "queued", "checking"];

/**
 * The job that lands the tasks of a team, one after the other, until none is left. In each state the one that has
 * waited longest goes first.
 */
export async function landTasks(job: JobContext, team: TeamRow["team"]): Promise<void> {
	const { store, root } = job;
	for (;;) {
		const currentTeam = (await store.teams.one.page({ team }, 1, root)).items[0];
		if (currentTeam === undefined) return;
		const tasks = (await store.tasks.ofTeam.page({ team }, MAX_ROWS, root)).items;
		const inOrder = LANDING_STATES.flatMap((state) =>
			tasks.filter((task) => task.state === state).sort((a, b) => a.changedAt - b.changedAt),
		);
		const next = inOrder[0];
		if (next === undefined) return;
		// A task stays in the repository it started in, even when the project's settings name another one by now.
		const teamWithFolder = { ...currentTeam, settings: { ...currentTeam.settings, folder: next.folder } };
		try {
			await withRepository("land", next.folder, root, (gitFolder) => landTask(job, teamWithFolder, next, gitFolder));
		} catch (error) {
			if (root.abortSignal?.aborted) throw error;
			// An error is not tried again here: that would hold up every task behind this one. The coordinator hears of
			// it, and the next task has its turn.
			const reason = error instanceof Error ? error.message : String(error);
			await sendBack(job, next, { reason, output: "" });
		}
	}
}

/** Gives a submission back to its coordinator, with the reason why it did not land. */
async function sendBack({ store, root }: JobContext, row: TaskRow, { reason, output }: Problem): Promise<void> {
	const text = `Your submission did not land on ${row.target}: ${reason}.${output && `\n\n${output}`}`;
	await store.patch(
		{
			task: row.task,
			from: LANDING_STATES,
			set: { state: "working", detail: reason, merged: "", mergedOn: "" },
			reports: [{ id: reportId("refused", row.task, `${row.commit}${Date.now()}`), session: row.session, text }],
		},
		root,
	);
}

/**
 * Takes one task a step further: moves its target when a person has said yes, else merges it and runs the checks.
 * In the row, `commit` is what the coordinator submitted, `merged` the commit the lander made of it, which is on no
 * branch yet, and `landed` that same commit once it is on the target.
 */
async function landTask(job: JobContext, team: TeamRow, row: TaskRow, gitFolder: string): Promise<void> {
	const { store, root } = job;
	const { task, title, target } = row;
	const approved = row.state === "approved";
	const patch = (set: TaskPatch, reports: { id: string; session: SessionId; text: string }[] = []) =>
		store.patch({ task, from: LANDING_STATES, set, reports }, root);
	if (approved) {
		const outcome = await moveTarget(team, row, gitFolder);
		if (outcome === "landed") {
			await deleteRef(team.settings.folder, checkedCommitRef(task));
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
		// `behind`: the commit has to be checked once more, mostly because something else has landed since. That happens
		// below as for a new task, only without a second question: the task stays `approved`, so the loop in `landTasks`
		// comes back to it and moves the target then.
		if (outcome !== "behind") return sendBack(job, row, outcome);
	}
	const checked = await mergeAndCheck(
		team,
		row,
		gitFolder,
		// An approved task stays `approved` while it is checked again.
		(detail) => patch({ detail, ...(!approved && { state: "checking" as const }) }),
		root.abortSignal,
	);
	if (isProblem(checked)) return sendBack(job, row, checked);
	const { merged, mergedOn } = checked;
	await patch({ merged, mergedOn, detail: "", ...(!approved && { state: "asking" as const, request: "" }) });
}
