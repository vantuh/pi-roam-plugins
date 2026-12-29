// How the project stands now, in words: the tasks at work, what finished last, how work lands. Main is told it before a
// message of its people (`../agents/note.ts`).

import { OVER } from "../contract.ts";
import { aheadOf, baseRef, refOf } from "../landing/git.ts";
import { asksPeople } from "../sessions/sessions.ts";
import { asMain, type Call, tasksOf } from "./caller.ts";

/** The most finished tasks Main is told of. */
const RECENT = 4;

/** How the project stands now, for Main. */
export async function now(call: Call): Promise<string> {
	const { settings, team } = await asMain(call);
	const tasks = await tasksOf(call);
	const open = tasks.filter(({ state }) => !OVER.includes(state));
	const lines: string[] = [];
	for (const { task, title, state, session, target, stopped, waitsFor, detail } of open) {
		const asks =
			state === "asking" ||
			(state === "working" && session !== "" && (await asksPeople(session, call.host, call.root)));
		const words =
			state === "asking"
				? "passed its checks; a person is asked whether to merge"
				: asks
					? "asks a person something"
					: waitsFor !== ""
						? `waits for "${tasks.find((each) => each.task === waitsFor)?.title ?? "another task"}"`
						: stopped !== ""
							? `stopped: ${stopped}. Yours to settle now`
							: [state, detail].filter(Boolean).join(", ");
		lines.push(`- "${title}" (task ${task}${session === "" ? "" : `, session ${session}`}) for ${target}: ${words}`);
	}
	const over = tasks
		.filter(({ state }) => OVER.includes(state))
		.sort((a, b) => b.changedAt - a.changedAt)
		.slice(0, RECENT)
		.map(({ title, state, landed, target }) =>
			state === "landed" ? `"${title}" landed on ${target} as ${landed.slice(0, 10)}` : `"${title}" ${state}`,
		);
	const { mode, target, base, pattern, folder, checks } = settings;
	const mrs = (await call.store.mrs({ team }, call.root)).filter(
		({ state }) => state === "asking" || state === "making",
	);
	const features =
		mode === "feature"
			? [...new Set(tasks.filter(({ state, base }) => state === "landed" && base !== "").map((row) => row.target))]
			: [];
	const unmerged: string[] = [];
	for (const branch of features) {
		const ahead = await aheadOf(folder, refOf(branch), await baseRef(folder, base, settings.remote)).catch(() => []);
		if (ahead.length > 0) unmerged.push(branch);
	}
	return [
		lines.length === 0 ? "Coordinators at work: none." : `Coordinators at work:\n${lines.join("\n")}`,
		...(over.length === 0 ? [] : [`Finished last: ${over.join("; ")}.`]),
		mode === "main"
			? `Tasks land on ${target}, in ${folder || "no folder yet: set it with configure"}.`
			: `Tasks land on feature branches (${pattern}, from ${base}), in ${folder}.`,
		...(unmerged.length === 0 ? [] : [`Feature branches with work that isn't on ${base}: ${unmerged.join(", ")}.`]),
		...(mrs.length === 0
			? []
			: [`A person is asked about a merge request for ${mrs.map((mr) => mr.branch).join(", ")}.`]),
		checks.length === 0
			? "No checks are set: nothing is tested before a landing."
			: `Checks before a landing: ${checks.join("; ")}.`,
	].join("\n");
}
