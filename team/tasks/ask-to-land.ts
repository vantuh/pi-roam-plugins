// The question whether a task that passed its checks may land: raised in its coordinator's session, and read again until
// somebody answered. A yes lets `land.ts` go on, a no goes back to the coordinator with the person's words.

import { filesToLand } from "../landing/lander.ts";
import { FILES, type LandInput, LandRequest } from "../requests.ts";
import { ask, outcomeOf } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import { type At, taskOf } from "./job.ts";

export async function askToLand(at: At, team: TeamRow, id: string): Promise<void> {
	const { store, host, root } = at;
	const row = await taskOf(at, id);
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
			files: files.slice(0, FILES).map(({ path, added, removed }) => ({ path, added, removed })),
			count: files.length,
			added: sum("added"),
			removed: sum("removed"),
			checks,
			diff: `git -C ${folder} show ${merged.slice(0, 10)}`,
		};
		const request = await ask(session, `land:${task}:${row.asked}`, { type: LandRequest.name, input }, host, root);
		await store.patch({ task, from: ["asking"], set: { request, asked: row.asked + 1 } }, root);
		return;
	}
	const answer = await outcomeOf(row.request, root);
	if (answer === undefined) return;
	if (answer === "nobody") return void (await store.patch({ task, from: ["asking"], set: { request: "" } }, root));
	const { by, yes, note } = answer;
	if (yes) {
		const reports =
			note === ""
				? []
				: [{ id: reportId("said", task, row.asked), session: team.main, text: yesText(row, by, note) }];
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

const yesText = ({ title }: TaskRow, by: string, note: string) =>
	`${by} said yes to merging "${title}" and added:\n\n${note}`;
