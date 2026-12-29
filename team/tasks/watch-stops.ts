// Noticing, at each look of `engine.ts`, a coordinator that ended its turn or failed with nothing under way: Main hears of
// it once. A task whose session somebody archived is ended here too.

import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { OVER } from "../contract.ts";
import { asksPeople, placeOf, standings } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import { NO_SESSION, type TaskRow, type TeamRow } from "../store/tables.ts";
import { close } from "./close.ts";
import type { At } from "./job.ts";

/** How long a coordinator rests before Main hears that it stopped: somebody may be writing. */
const QUIET = 60_000;

const failedRun = ({ run, reason }: SessionSummary) => run === "failed" && reason !== "reset";

/** Tells Main once of each coordinator that stopped with nothing under way. */
export async function watchStops(
	{ store, host, root }: At,
	team: TeamRow,
	tasks: readonly TaskRow[],
	resting: Map<string, number>,
): Promise<void> {
	const open = tasks.filter(({ state, session }) => !OVER.includes(state) && session !== NO_SESSION);
	const now = await standings(
		open.map(({ session }) => session),
		root,
	);
	for (const row of open) {
		const { task, session, stopped, waitsFor, title, state, gitBranch } = row;
		const standing = now.get(session);
		if (standing === undefined) {
			// Nobody works on it any more, and nobody can be asked there. Deleted, the store hears of it itself.
			if (state === "approved" || state === "starting" || (await placeOf(session, root)) !== "archived") continue;
			const report = `The session of the task "${title}" was archived, so the task is over. What it committed stays on ${gitBranch}.`;
			await close({ store, host, root }, row, report, team.main);
			continue;
		}
		if (state !== "working") continue;
		if (standing.run === "busy" || standing.busy > 0) {
			resting.delete(task);
			if (stopped !== "") await store.patch({ task, from: ["working"], set: { stopped: "" } }, root);
			continue;
		}
		if (stopped !== "" || waitsFor !== "") continue;
		const failed = failedRun(standing);
		const since = resting.get(task) ?? Date.now();
		resting.set(task, since);
		if (!failed && Date.now() - since < QUIET) continue;
		if (!failed && (await asksPeople(session, host, root))) continue;
		resting.delete(task);
		const why = failed
			? `its run failed: ${standing.reason ?? "no reason given"}`
			: "it ended its turn without submitting";
		await store.patch(
			{
				task,
				from: ["working"],
				set: { stopped: why },
				reports: [
					{
						id: reportId("stopped", task, Date.now()),
						session: team.main,
						text: `The coordinator of "${title}" (task ${task}, session ${session}) stopped: ${why}. It doesn't go on by itself. Settle it in this turn: write its session what to do, conclude the task, or record with \`wait\` what it waits for.`,
					},
				],
			},
			root,
		);
	}
}
