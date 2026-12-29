// What is left of a finished task: its worktree and git branch go, unless work would be lost with them, and later its
// session is archived.

import { existsSync } from "node:fs";
import { OVER } from "../contract.ts";
import { aheadOf, branchAt, commitOf, commonOf, dropRef, refOf, removeWorktree, uncommitted } from "../landing/git.ts";
import { keptRef } from "../landing/lander.ts";
import { setArchived, standings, takeBack } from "../sessions/sessions.ts";
import { NO_SESSION, type TaskRow } from "../store/tables.ts";
import { type At, taskOf } from "./job.ts";

/** Takes a finished task's worktree away, once its session rests; nothing that isn't on the target is lost. */
export async function cleanUp(at: At, id: string): Promise<void> {
	const { store, host, root } = at;
	const row = await taskOf(at, id);
	if (row === undefined || row.cleaned === 1) return;
	const { task, session, folder, worktree, gitBranch, target, request, state, commit } = row;
	if (session !== NO_SESSION) {
		if (request !== "") await takeBack(session, request, host, root);
		const standing = (await standings([session], root)).get(session);
		if (standing !== undefined && (standing.run === "busy" || standing.busy > 0)) return;
	}
	const done = (detail: string) =>
		store.patch({ task, from: [...OVER], set: { cleaned: 1, request: "", ...(detail && { detail }) } }, root);
	if ((await commonOf(folder)) === "") return void (await done(`${folder} is no repository any more`));
	// Without a session nobody ever worked there.
	if (session !== NO_SESSION && existsSync(worktree)) {
		const why = await leftIn(worktree, gitBranch);
		if (why !== "") return void (await done(`${why}, so its worktree is kept: ${worktree}`));
	}
	await removeWorktree(folder, worktree);
	await dropRef(folder, keptRef(task));
	const tip = await commitOf(folder, refOf(gitBranch));
	// Landed as one commit, its own are on no other branch: what came after its submission would be lost.
	const isDone =
		tip === "" ||
		(state === "landed"
			? tip === commit
			: (await aheadOf(folder, tip, refOf(target)).catch(() => ["not known"])).length === 0);
	if (isDone) await dropRef(folder, refOf(gitBranch));
	await done(isDone ? "" : `commits that didn't land stay on the git branch ${gitBranch}`);
}

/** Why worktree `cwd` holds work that only it has; empty when it holds none. */
async function leftIn(cwd: string, branch: string): Promise<string> {
	try {
		if ((await uncommitted(cwd)) !== "") return "it has changes that aren't committed";
		return (await branchAt(cwd)) === branch ? "" : `it isn't on ${branch}`;
	} catch {
		return "git can't read it";
	}
}

/** Archives a finished task's session. */
export async function archive({ store, root }: At, task: TaskRow): Promise<void> {
	if (task.session !== NO_SESSION) await setArchived(task.project, task.session, true, root);
	await store.patch({ task: task.task, from: [...OVER], set: { archived: 1 } }, root);
}
