// A feature's merge request. `proposeMr` records that Main wants one; `followMr`, a job of `engine.ts`, asks a person, and
// after their yes has `../landing/merge-request.ts` push the branch and open it.

import { OVER } from "../contract.ts";
import { aheadOf, baseRef, commitOf, refOf } from "../landing/git.ts";
import { makeMr } from "../landing/merge-request.ts";
import { featureBranch } from "../landing/places.ts";
import { FILES, type MrInput, MrRequest } from "../requests.ts";
import { ask, outcomeOf } from "../sessions/sessions.ts";
import { newId, reportId } from "../store/store.ts";
import type { MrRow, TeamRow } from "../store/tables.ts";
import { asMain, type Call, refused, tasksOf } from "./caller.ts";
import type { At } from "./job.ts";

export async function proposeMr(
	call: Call,
	{ feature, title, description }: { feature: string; title: string; description: string },
): Promise<string> {
	const { settings, team } = await asMain(call);
	const { mode, folder, pattern, base } = settings;
	if (mode !== "feature") throw refused("tasks here land on one branch: there is no merge request to open");
	const branch = featureBranch(pattern, feature);
	if ((await commitOf(folder, refOf(branch))) === "") throw refused(`there is no feature branch ${branch}`);
	const open = (await tasksOf(call)).filter((row) => row.target === branch && !OVER.includes(row.state));
	if (open.length > 0) throw refused(`still at work on ${branch}: ${open.map((row) => `"${row.title}"`).join(", ")}`);
	const asked = (await call.store.mrs({ team }, call.root)).find(
		(mr) => mr.branch === branch && (mr.state === "asking" || mr.state === "making"),
	);
	if (asked !== undefined) return "A person is asked about this one already.";
	if ((await aheadOf(folder, refOf(branch), await baseRef(folder, base, settings.remote))).length === 0)
		throw refused(`${branch} has nothing that ${base} hasn't`);
	const commit = await commitOf(folder, refOf(branch));
	const { remote } = settings;
	await call.store.addMr({ mr: newId(), team, branch, base, title, description, folder, remote, commit }, call.root);
	return "A person is asked here whether to push it and open the merge request. End your turn; you hear what came of it.";
}

export async function followMr({ store, host, root }: At, team: TeamRow, row: MrRow): Promise<void> {
	const { mr, branch, base, title, description, folder, remote, commit } = row;
	const tellMain = (text: string) => [{ id: reportId("mr", mr), session: team.main, text }];
	if (row.state === "asking") {
		if (row.request === "") {
			const commits = (await aheadOf(folder, commit, await baseRef(folder, base, remote))).slice(0, FILES);
			const input: MrInput = { branch, base, title, description, commits };
			const request = await ask(team.main, `mr:${mr}`, { type: MrRequest.name, input }, host, root);
			await store.patchMr({ mr, from: "asking", set: { request } }, root);
			return;
		}
		const answer = await outcomeOf(row.request, root);
		if (answer === undefined) return;
		if (answer !== "nobody" && answer.yes)
			return void (await store.patchMr({ mr, from: "asking", set: { state: "making" } }, root));
		const why = answer === "nobody" ? "the question was closed" : answer.note || "they didn't say why";
		const text = `No merge request for ${branch}: ${why}. Nothing was pushed.`;
		await store.patchMr({ mr, from: "asking", set: { state: "refused" }, reports: tellMain(text) }, root);
		return;
	}
	const made = await makeMr(row, root.abortSignal);
	const set = { state: made.ok ? ("made" as const) : ("failed" as const), url: made.url };
	await store.patchMr({ mr, from: "making", set, reports: tellMain(made.said) }, root);
}
