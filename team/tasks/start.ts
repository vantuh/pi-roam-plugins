// Starting a task, in two halves. `createTask` is what Main's tool `start` calls: it only writes the task into the
// store. A moment later the engine runs `startTask`, which makes the worktree and the coordinator's session, and sends
// it the brief.

import { join } from "node:path";
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import type { CardOfTask, TaskId } from "../contract.ts";
import {
	addWorktree,
	branchRef,
	commitOf,
	ensureFeatureBranch,
	isBranchName,
	removeWorktree,
	sharedGitFolderOf,
	tipOf,
} from "../landing/git.ts";
import { runSetup } from "../landing/lander.ts";
import { featureBranchName, slugOf, worktreesFolderOf } from "../landing/places.ts";
import { cardBrief, whyNoCard } from "../sessions/cards.ts";
import { makeCoordinatorSession } from "../sessions/coordinator-session.ts";
import { rename, sessionNamed, setArchived } from "../sessions/sessions.ts";
import { newId, reportId } from "../store/store.ts";
import { NO_SESSION, type TaskPatch, type TeamRow } from "../store/tables.ts";
import { type AgentCall, refusedCall, requireMain } from "./caller.ts";
import { type JobContext, readTask, withRepository } from "./job.ts";
import { checkSettings } from "./settings.ts";

/**
 * Stores a new task in the state `starting`. `toolCall` is the id of Main's tool call: when the same call comes again,
 * after a restart, the answer is the task it made the first time.
 */
export async function createTask(
	call: AgentCall,
	{
		title,
		prompt,
		feature,
		card,
		call: toolCall,
	}: {
		title: string;
		prompt: string;
		feature?: string;
		card?: CardOfTask;
		call: string;
	},
): Promise<{ task: TaskId; target: string }> {
	const { project, settings } = await requireMain(call);
	await checkSettings(settings);
	const { mode, folder, pattern } = settings;
	if (mode === "feature" && feature === undefined)
		throw refusedCall(
			"tasks here land on a feature branch: say with `feature` which one, a new name or one under way",
		);
	const target = mode === "main" ? settings.target : featureBranchName(pattern, feature!);
	if (!(await isBranchName(folder, target))) throw refusedCall(`${target} is no branch name git takes`);
	const noCard = card === undefined ? "" : await whyNoCard(project, card, call.root);
	if (noCard !== "")
		throw refusedCall(
			`${noCard}. Take both ids from the person's message or the board's tools, or leave \`card\` out`,
		);
	const task = newId() as TaskId;
	const slug = [slugOf(title), task.slice(-6)].filter((part) => part !== "").join("-");
	const created = await call.store.addTask(
		{
			task,
			team: call.team,
			project,
			title: title.trim(),
			prompt,
			call: toolCall,
			folder,
			target,
			// Empty where all tasks land on one branch: then there is no feature branch to make.
			base: mode === "main" ? "" : settings.base,
			gitBranch: `team/${slug}`,
			worktree: join(worktreesFolderOf(await sharedGitFolderOf(folder)), slug),
			board: card?.board ?? "",
			card: card?.task ?? "",
		},
		call.root,
	);
	return { task: created, target };
}

/**
 * The job for a task in the state `starting`. Each step is stored once it is done (`prepared`, `session`), so that
 * after a crash or a reload the next run goes on from there. After an error there is no next run: the task is `failed`,
 * and Main hears why.
 */
export async function startTask(job: JobContext, team: TeamRow, id: string): Promise<void> {
	const { store, root } = job;
	const row = await readTask(job, id);
	if (row?.state !== "starting") return;
	const { task, title, target, base, gitBranch, worktree, folder, project } = row;
	const patch = (set: TaskPatch, reports = [] as { id: string; session: SessionId; text: string }[]) =>
		store.patch({ task, from: ["starting"], set, reports }, root);
	const signal = root.abortSignal;
	const feature = { branch: target, base, remote: team.settings.remote };
	let { session } = row;
	try {
		if (row.prepared === 0) {
			// An earlier try may have been cut off half way. What it left can go: no agent has worked in it yet.
			await removeWorktree(folder, worktree);
			// Only a task on a feature branch has a `base`. Two tasks of a new feature can start at the same moment, so
			// the branch is made by one at a time.
			const featureBranchMissing = base !== "" && (await commitOf(folder, branchRef(target))) === "";
			if (featureBranchMissing)
				await withRepository("feature", folder, root, () => ensureFeatureBranch(folder, feature, signal));
			await addWorktree(folder, { path: worktree, commit: await tipOf(folder, target), branch: gitBranch }, signal);
			const setupProblem = await runSetup({ ...team.settings, folder }, worktree, signal);
			if (setupProblem !== undefined) throw new Error(`${setupProblem.reason}\n${setupProblem.output}`.trim());
			await patch({ prepared: 1 });
		}
		if (session === NO_SESSION) {
			// Pi Roam can't be told to make a session only once. So it is first made under a name that only this task has:
			// if a crash comes before the session is stored, the next try finds it by that name. It gets its real title at
			// the end.
			const temporaryName = `Task ${task}`;
			const found = await sessionNamed(project, temporaryName, root);
			// Making the worktree can take minutes, and a person may have closed the task meanwhile. Then no session is
			// made; one that is there already is archived below.
			if (found === undefined && (await readTask(job, id))?.state !== "starting") return;
			session = sessionOf(found ?? (await makeCoordinatorSession(team, row, temporaryName, root)));
			// Closed meanwhile: nobody needs the session.
			if ((await patch({ session })).done === 0) return await setArchived(project, session, true, root);
		}
	} catch (error) {
		if (signal?.aborted) throw error;
		const why = error instanceof Error ? error.message : String(error);
		await patch({ state: "failed", detail: why.split("\n")[0]! }, [
			{ id: reportId("failed", task), session: team.main, text: `The task "${title}" could not start: ${why}` },
		]);
		return;
	}
	await rename(session, title, root);
	const brief = row.card === "" ? row.prompt : row.prompt + cardBrief(row);
	await patch({ state: "working" }, [{ id: reportId("task", task), session, text: brief }]);
}
