// The question to a person whether a task that passed its checks may land. It is asked in the session of the task's
// coordinator. A yes lets `land.ts` go on; a no goes back to the coordinator, with what the person wrote.

import { filesToLand } from "../landing/lander.ts";
import { type LandInput, LandQuestion, MOST_LISTED } from "../questions.ts";
import { answerTo, askPeople } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import { type JobContext, readTask } from "./job.ts";

/**
 * The job for a task in the state `asking`. It never waits for the answer: the first run asks, and each later one, a
 * second apart, looks whether somebody has answered.
 */
export async function askToLand(job: JobContext, team: TeamRow, id: string): Promise<void> {
	const { store, host, root } = job;
	const row = await readTask(job, id);
	if (row?.state !== "asking") return;
	const { task, title, target, session, merged, folder } = row;
	const { checks } = team.settings;
	if (row.request === "") {
		const files = await filesToLand(row);
		const sum = (of: "added" | "removed") => files.reduce((all, file) => all + file[of], 0);
		const input: LandInput = {
			title,
			target,
			summary: row.summary,
			message: row.message,
			files: files.slice(0, MOST_LISTED).map(({ path, added, removed }) => ({ path, added, removed })),
			count: files.length,
			added: sum("added"),
			removed: sum("removed"),
			checks,
			diff: `git -C ${folder} show ${merged.slice(0, 10)}`,
		};
		const request = await askPeople(
			session,
			`land:${task}:${row.asked}`,
			{ type: LandQuestion.name, input },
			host,
			root,
		);
		await store.patch({ task, from: ["asking"], set: { request, asked: row.asked + 1 } }, root);
		return;
	}
	const answer = await answerTo(row.request, root);
	if (answer === undefined) return;
	// The question ended without an answer: the next look asks again.
	if (answer === "nobody") return void (await store.patch({ task, from: ["asking"], set: { request: "" } }, root));
	const { by, yes, note } = answer;
	if (yes) {
		const reports =
			note === ""
				? []
				: [{ id: reportId("said", task, row.asked), session: team.main, text: yesWithNote(row, by, note) }];
		await store.patch({ task, from: ["asking"], set: { state: "approved", request: "" }, reports }, root);
		return;
	}
	const text = `${by} doesn't want it merged yet${note === "" ? ", and didn't say why: ask them here" : `:\n\n${note}`}`;
	await store.patch(
		{
			task,
			from: ["asking"],
			set: { state: "working", request: "", detail: "", merged: "", mergedOn: "" },
			reports: [{ id: reportId("not-yet", task, row.asked), session, text }],
		},
		root,
	);
}

const yesWithNote = ({ title }: TaskRow, by: string, note: string) =>
	`${by} said yes to merging "${title}" and added:\n\n${note}`;
