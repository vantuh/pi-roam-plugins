// Starting a task. Main's call `start` only writes its row; `startTask`, a job of `engine.ts`, then makes the worktree and
// the coordinator's session, and sends it the brief.

import { join } from "node:path";
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import type { TaskId } from "../contract.ts";
import {
	addWorktree,
	commitOf,
	commonOf,
	ensureFeature,
	isBranchName,
	refOf,
	removeWorktree,
	tipOf,
} from "../landing/git.ts";
import { setUp } from "../landing/lander.ts";
import { featureBranch, rootOf, slugOf } from "../landing/places.ts";
import { makeCoordinator } from "../sessions/coordinator-session.ts";
import { rename, sessionNamed, setArchived } from "../sessions/sessions.ts";
import { newId, reportId } from "../store/store.ts";
import { NO_SESSION, type TaskPatch, type TeamRow } from "../store/tables.ts";
import { asMain, type Call, refused } from "./caller.ts";
import { type At, taskOf, withRepository } from "./job.ts";
import { checkSettings } from "./settings.ts";

export async function start(
	call: Call,
	{ title, prompt, feature, call: toolCall }: { title: string; prompt: string; feature?: string; call: string },
): Promise<{ task: TaskId; target: string }> {
	const { project, settings } = await asMain(call);
	await checkSettings(settings);
	const { mode, folder, pattern } = settings;
	if (mode === "feature" && feature === undefined)
		throw refused("tasks here land on a feature branch: say with `feature` which one, a new name or one under way");
	const target = mode === "main" ? settings.target : featureBranch(pattern, feature!);
	if (!(await isBranchName(folder, target))) throw refused(`${target} is no branch name git takes`);
	const task = newId() as TaskId;
	const slug = [slugOf(title), task.slice(-6)].filter((part) => part !== "").join("-");
	const made = await call.store.addTask(
		{
			task,
			team: call.team,
			project,
			title: title.trim(),
			prompt,
			call: toolCall,
			folder,
			target,
			base: mode === "main" ? "" : settings.base,
			gitBranch: `team/${slug}`,
			worktree: join(rootOf(await commonOf(folder)), slug),
		},
		call.root,
	);
	return { task: made, target };
}

export async function startTask(at: At, team: TeamRow, id: string): Promise<void> {
	const { store, root } = at;
	const row = await taskOf(at, id);
	if (row?.state !== "starting") return;
	const { task, title, target, base, gitBranch, worktree, folder, project } = row;
	const patch = (set: TaskPatch, reports = [] as { id: string; session: SessionId; text: string }[]) =>
		store.patch({ task, from: ["starting"], set, reports }, root);
	const signal = root.abortSignal;
	const feature = { branch: target, base, remote: team.settings.remote };
	let { session } = row;
	try {
		if (row.prepared === 0) {
			// A first try that a crash cut off left nothing anybody worked in.
			await removeWorktree(folder, worktree);
			if (base !== "" && (await commitOf(folder, refOf(target))) === "")
				await withRepository("feature", folder, root, () => ensureFeature(folder, feature, signal));
			await addWorktree(folder, { path: worktree, commit: await tipOf(folder, target), branch: gitBranch }, signal);
			const failed = await setUp({ ...team.settings, folder }, worktree, signal);
			if (failed !== undefined) throw new Error(`${failed.reason}\n${failed.output}`.trim());
			await patch({ prepared: 1 });
		}
		if (session === NO_SESSION) {
			// Made under a name of its own first, by which a make that a crash cut off is found again.
			const making = `Task ${task}`;
			const found = await sessionNamed(project, making, root);
			// A person may have closed it while its worktree was made.
			if (found === undefined && (await taskOf(at, id))?.state !== "starting") return;
			session = sessionOf(found ?? (await makeCoordinator(team, row, making, root)));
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
	await patch({ state: "working" }, [{ id: reportId("task", task), session, text: row.prompt }]);
}
