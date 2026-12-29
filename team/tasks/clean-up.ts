// Tidying up after a finished task: its worktree and its git branch are removed, unless work would be lost with them,
// and later its session is archived.

import { existsSync } from "node:fs";
import { FINAL_STATES } from "../contract.ts";
import {
	branchRef,
	checkedOutBranch,
	commitOf,
	commitsAhead,
	deleteRef,
	removeWorktree,
	sharedGitFolderOf,
	uncommittedFiles,
} from "../landing/git.ts";
import { checkedCommitRef } from "../landing/lander.ts";
import { activityOf, setArchived, withdrawQuestion } from "../sessions/sessions.ts";
import { NO_SESSION, type TaskRow } from "../store/tables.ts";
import { type JobContext, readTask } from "./job.ts";

/**
 * Removes a finished task's worktree and branch, once its session does nothing any more. Whatever exists nowhere else
 * is kept, and the task's `detail` then says where.
 */
export async function cleanUp(job: JobContext, id: string): Promise<void> {
	const { store, host, root } = job;
	const row = await readTask(job, id);
	if (row === undefined || row.cleaned === 1) return;
	const { task, session, folder, worktree, gitBranch, target, request, state, commit } = row;
	if (session !== NO_SESSION) {
		if (request !== "") await withdrawQuestion(session, request, host, root);
		const activity = (await activityOf([session], root)).get(session);
		if (activity !== undefined && (activity.run === "busy" || activity.busy > 0)) return;
	}
	const markCleaned = (detail: string) =>
		store.patch({ task, from: [...FINAL_STATES], set: { cleaned: 1, request: "", ...(detail && { detail }) } }, root);
	if ((await sharedGitFolderOf(folder)) === "") return void (await markCleaned(`${folder} is no repository any more`));
	// Before there was a session nobody worked in the worktree, so there is nothing to keep.
	if (session !== NO_SESSION && existsSync(worktree)) {
		const why = await whyKeepWorktree(worktree, gitBranch);
		if (why !== "") return void (await markCleaned(`${why}, so its worktree is kept: ${worktree}`));
	}
	await removeWorktree(folder, worktree);
	await deleteRef(folder, checkedCommitRef(task));
	const tip = await commitOf(folder, branchRef(gitBranch));
	// A task lands as one new commit, so its own commits are on no other branch, and git can't tell that their work has
	// landed. The branch can go when it is still at the commit that was submitted: whatever was added after that would
	// be lost. A task that didn't land has a branch without work only when all its commits are on the target.
	const branchCanGo =
		tip === "" ||
		(state === "landed"
			? tip === commit
			: // When git can't say, the branch stays.
				(await commitsAhead(folder, tip, branchRef(target)).catch(() => ["not known"])).length === 0);
	if (branchCanGo) await deleteRef(folder, branchRef(gitBranch));
	await markCleaned(branchCanGo ? "" : `commits that didn't land stay on the git branch ${gitBranch}`);
}

/** Why the worktree may hold work that is nowhere else; an empty text when it doesn't. */
async function whyKeepWorktree(worktree: string, branch: string): Promise<string> {
	try {
		if ((await uncommittedFiles(worktree)) !== "") return "it has changes that aren't committed";
		return (await checkedOutBranch(worktree)) === branch ? "" : `it isn't on ${branch}`;
	} catch {
		return "git can't read it";
	}
}

/** Archives the session of a finished task. */
export async function archiveSession({ store, root }: JobContext, task: TaskRow): Promise<void> {
	if (task.session !== NO_SESSION) await setArchived(task.project, task.session, true, root);
	await store.patch({ task: task.task, from: [...FINAL_STATES], set: { archived: 1 } }, root);
}
