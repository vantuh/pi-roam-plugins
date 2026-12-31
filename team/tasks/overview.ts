// How the project stands, in words: the tasks at work, what finished last, how work lands. Main reads it in front of
// the messages it gets (`../agents/overview-note.ts`).

import { FINAL_STATES } from "../contract.ts";
import { baseRefOf, branchRef, commitsAhead } from "../landing/git.ts";
import { hasOpenQuestion } from "../sessions/sessions.ts";
import type { TaskRow } from "../store/tables.ts";
import { type AgentCall, requireMain, tasksOf } from "./caller.ts";
import { talksWithPerson } from "./watch-stops.ts";

/** How many of the finished tasks Main is told of. */
const FINISHED_TOLD = 4;

/** The overview for Main. The contract calls it `now`, and Main reads it as `<now>`. */
export async function projectOverview(call: AgentCall): Promise<string> {
	const { settings, team } = await requireMain(call);
	const tasks = await tasksOf(call);
	const unfinished = tasks.filter(({ state }) => !FINAL_STATES.includes(state));
	const lines: string[] = [];
	for (const row of unfinished) {
		const { task, title, session, target } = row;
		const doing = await whatItDoes(call, row, tasks);
		lines.push(`- "${title}" (task ${task}${session === "" ? "" : `, session ${session}`}) for ${target}: ${doing}`);
	}
	const finished = tasks
		.filter(({ state }) => FINAL_STATES.includes(state))
		.sort((a, b) => b.changedAt - a.changedAt)
		.slice(0, FINISHED_TOLD)
		.map(({ title, state, landed, target }) =>
			state === "landed" ? `"${title}" landed on ${target} as ${landed.slice(0, 10)}` : `"${title}" ${state}`,
		);
	const { mode, target, base, pattern, folder, checks } = settings;
	const openMergeRequests = (await call.store.mrs({ team }, call.root)).filter(
		({ state }) => state === "asking" || state === "making",
	);
	const featureBranches =
		mode === "feature"
			? [...new Set(tasks.filter(({ state, base }) => state === "landed" && base !== "").map((row) => row.target))]
			: [];
	const unmerged: string[] = [];
	for (const branch of featureBranches) {
		const ahead = await commitsAhead(folder, branchRef(branch), await baseRefOf(folder, base, settings.remote)).catch(
			() => [],
		);
		if (ahead.length > 0) unmerged.push(branch);
	}
	return [
		lines.length === 0 ? "Coordinators at work: none." : `Coordinators at work:\n${lines.join("\n")}`,
		...(finished.length === 0 ? [] : [`Finished last: ${finished.join("; ")}.`]),
		mode === "main"
			? `Tasks land on ${target}, in ${folder || "no folder yet: set it with configure"}.`
			: `Tasks land on feature branches (${pattern}, from ${base}), in ${folder}.`,
		...(unmerged.length === 0 ? [] : [`Feature branches with work that isn't on ${base}: ${unmerged.join(", ")}.`]),
		...(openMergeRequests.length === 0
			? []
			: [
					`A person is asked about a merge request for ${openMergeRequests.map((mergeRequest) => mergeRequest.branch).join(", ")}.`,
				]),
		checks.length === 0
			? "No checks are set: nothing is tested before a landing."
			: `Checks before a landing: ${checks.join("; ")}.`,
	].join("\n");
}

/** What an unfinished task does now, in words. Of several things that are true at once, the first one below counts. */
async function whatItDoes(call: AgentCall, row: TaskRow, tasks: readonly TaskRow[]): Promise<string> {
	const { task, state, session, stopped, waitsFor, detail } = row;
	if (state === "asking") return "passed its checks; a person is asked whether to merge";
	if (state === "working" && session !== "" && (await hasOpenQuestion(session, call.host, call.root)))
		return "asks a person something";
	if (waitsFor !== "") return `waits for "${tasks.find((each) => each.task === waitsFor)?.title ?? "another task"}"`;
	if (stopped !== "") return `stopped: ${stopped}. Yours to settle now`;
	if (state === "working" && talksWithPerson(task)) return "talks with a person in its chat: leave it to them";
	return [state, detail].filter(Boolean).join(", ");
}
