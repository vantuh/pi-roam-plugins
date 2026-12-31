// Noticing, at each look of the engine, a coordinator that stopped: it ended its turn or failed, and nothing is under
// way that would wake it. Main hears of it once. One that answered a person in its chat waits for that person and has
// not stopped. A task whose session somebody archived is ended here too.

import { reportError } from "@earendil-works/pi-roam/v1";
import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { FINAL_STATES } from "../contract.ts";
import { activityOf, availabilityOf, hasOpenQuestion, type Root, wasAskedByPerson } from "../sessions/sessions.ts";
import { reportId } from "../store/store.ts";
import { NO_SESSION, type TaskRow, type TeamRow } from "../store/tables.ts";
import { closeTask } from "./close.ts";
import type { JobContext } from "./job.ts";

/**
 * How long a coordinator has to do nothing before Main hears that it stopped. Until then somebody may be about to write
 * to it.
 */
const REST_BEFORE_STOPPED = 60_000;

/**
 * The tasks whose coordinator talks with a person, each with the time of its answer to them: until there is a newer one,
 * its chat needn't be read again. In memory only, like `restingSince`: when it is lost, the chat is read once more.
 */
const talks = new Map<string, number>();
export const talksWithPerson = (task: string): boolean => talks.has(task);

/** A run also ends as failed when the agent starts its conversation anew (`reset`): that is no failure. */
const runFailed = ({ run, reason }: SessionSummary) => run === "failed" && reason !== "reset";

/**
 * Tells Main once of each coordinator that stopped. The task then has a `stopped` text, which goes again as soon as its
 * coordinator works.
 */
export async function watchStops(
	{ store, host, root }: JobContext,
	team: TeamRow,
	tasks: readonly TaskRow[],
	restingSince: Map<string, number>,
): Promise<void> {
	const unfinished = tasks.filter(({ state, session }) => !FINAL_STATES.includes(state) && session !== NO_SESSION);
	const activities = await activityOf(
		unfinished.map(({ session }) => session),
		root,
	);
	for (const row of unfinished) {
		const { task, session, stopped, waitsFor, title, state, gitBranch, detail } = row;
		const activity = activities.get(session);
		if (activity === undefined) {
			// Without an activity the session is archived, deleted, or so new that it hasn't reported one yet, so the
			// check for `archived` is needed. An archived session ends its task, as nobody works there and nobody can be
			// asked there. For a deleted one the store has done that already (`sessionGone`).
			if (state === "approved" || state === "starting" || (await availabilityOf(session, root)) !== "archived")
				continue;
			const report = `The session of the task "${title}" was archived, so the task is over. What it committed stays on ${gitBranch}.`;
			await closeTask({ store, host, root }, row, report, team.main);
			continue;
		}
		if (state !== "working") continue;
		// `busy` counts the conversations at work: a coordinator that waits for its helper has not stopped.
		if (activity.run === "busy" || activity.busy > 0) {
			restingSince.delete(task);
			talks.delete(task);
			if (stopped !== "") await store.patch({ task, from: ["working"], set: { stopped: "" } }, root);
			continue;
		}
		if (stopped !== "" || waitsFor !== "") continue;
		const failed = runFailed(activity);
		// At work, `detail` says why the last submission didn't land. That is to be settled, whoever wrote last.
		const mayTalk = !failed && detail === "";
		if (mayTalk && talks.get(task) === activity.answeredAt) continue;
		const since = restingSince.get(task) ?? Date.now();
		restingSince.set(task, since);
		if (!failed && Date.now() - since < REST_BEFORE_STOPPED) continue;
		if (!failed && (await hasOpenQuestion(session, host, root))) continue;
		if (mayTalk && (await answeredPerson(session, activity, root))) {
			talks.set(task, activity.answeredAt);
			continue;
		}
		// Reading a chat can take a while, and somebody may have woken this one meanwhile: then the next look decides.
		const now = (await activityOf([session], root)).get(session);
		if (now?.run !== activity.run || now.busy > 0 || now.answeredAt !== activity.answeredAt) continue;
		restingSince.delete(task);
		const why = failed
			? `its run failed: ${activity.reason ?? "no reason given"}`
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

/** `wasAskedByPerson`, and no where the chat can't be read: better told of a talk than never of a stop. */
async function answeredPerson(session: TaskRow["session"], { main }: SessionSummary, root: Root): Promise<boolean> {
	try {
		return await wasAskedByPerson(session, main, root);
	} catch (error) {
		root.abortSignal?.throwIfAborted();
		reportError(`team: reading the chat of session ${session}; taken for stopped`, error, root);
		return false;
	}
}
