// A feature's merge request. `proposeMergeRequest` stores that Main wants one; `followMergeRequest`, a job of the
// engine, asks a person. After their yes `../landing/merge-request.ts` pushes the branch and opens it.

import { FINAL_STATES } from "../contract.ts";
import { baseRefOf, branchRef, commitOf, commitsAhead } from "../landing/git.ts";
import { openMergeRequest } from "../landing/merge-request.ts";
import { featureBranchName } from "../landing/places.ts";
import { type MergeRequestInput, MergeRequestQuestion, MOST_LISTED } from "../questions.ts";
import { answerTo, askPeople } from "../sessions/sessions.ts";
import { newId, reportId } from "../store/store.ts";
import type { MergeRequestRow, TeamRow } from "../store/tables.ts";
import { type AgentCall, refusedCall, requireMain, tasksOf } from "./caller.ts";
import type { JobContext } from "./job.ts";

/**
 * What Main's tool `propose_mr` calls: refuses it while a merge request makes no sense, else stores it with the commit
 * people are asked about.
 */
export async function proposeMergeRequest(
	call: AgentCall,
	{ feature, title, description }: { feature: string; title: string; description: string },
): Promise<string> {
	const { settings, team } = await requireMain(call);
	const { mode, folder, pattern, base } = settings;
	if (mode !== "feature") throw refusedCall("tasks here land on one branch: there is no merge request to open");
	const branch = featureBranchName(pattern, feature);
	if ((await commitOf(folder, branchRef(branch))) === "") throw refusedCall(`there is no feature branch ${branch}`);
	const unfinished = (await tasksOf(call)).filter((row) => row.target === branch && !FINAL_STATES.includes(row.state));
	if (unfinished.length > 0)
		throw refusedCall(`still at work on ${branch}: ${unfinished.map((row) => `"${row.title}"`).join(", ")}`);
	const alreadyAsked = (await call.store.mrs({ team }, call.root)).find(
		(mergeRequest) =>
			mergeRequest.branch === branch && (mergeRequest.state === "asking" || mergeRequest.state === "making"),
	);
	if (alreadyAsked !== undefined) return "A person is asked about this one already.";
	if ((await commitsAhead(folder, branchRef(branch), await baseRefOf(folder, base, settings.remote))).length === 0)
		throw refusedCall(`${branch} has nothing that ${base} hasn't`);
	const commit = await commitOf(folder, branchRef(branch));
	const { remote } = settings;
	await call.store.addMr({ mr: newId(), team, branch, base, title, description, folder, remote, commit }, call.root);
	return "A person is asked here whether to push it and open the merge request. End your turn; you hear what came of it.";
}

/**
 * The job for a merge request that isn't settled. As with a landing, one run asks, and later ones look for the answer.
 */
export async function followMergeRequest(
	{ store, host, root }: JobContext,
	team: TeamRow,
	row: MergeRequestRow,
): Promise<void> {
	const { mr, branch, base, title, description, folder, remote, commit } = row;
	const reportToMain = (text: string) => [{ id: reportId("mr", mr), session: team.main, text }];
	if (row.state === "asking") {
		if (row.request === "") {
			const commits = (await commitsAhead(folder, commit, await baseRefOf(folder, base, remote))).slice(
				0,
				MOST_LISTED,
			);
			const input: MergeRequestInput = { branch, base, title, description, commits };
			const request = await askPeople(team.main, `mr:${mr}`, { type: MergeRequestQuestion.name, input }, host, root);
			await store.patchMr({ mr, from: "asking", set: { request } }, root);
			return;
		}
		const answer = await answerTo(row.request, root);
		if (answer === undefined) return;
		if (answer !== "nobody" && answer.yes)
			return void (await store.patchMr({ mr, from: "asking", set: { state: "making" } }, root));
		const why = answer === "nobody" ? "the question was closed" : answer.note || "they didn't say why";
		const text = `No merge request for ${branch}: ${why}. Nothing was pushed.`;
		await store.patchMr({ mr, from: "asking", set: { state: "refused" }, reports: reportToMain(text) }, root);
		return;
	}
	const result = await openMergeRequest(row, root.abortSignal);
	const set = { state: result.ok ? ("made" as const) : ("failed" as const), url: result.url };
	await store.patchMr({ mr, from: "making", set, reports: reportToMain(result.message) }, root);
}
