// The lander: plain code, no agent. It makes a task one commit on top of its target, in a worktree that only the lander
// uses; runs the project's checks on that; and moves the target once a person has said yes. `../tasks/land.ts` calls it
// for one task at a time in each repository.
// It goes by what git really has, not by what it did before. So a run that a crash or a reload cut off can simply begin
// again.

import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import type { Settings } from "../contract.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import {
	addWorktree,
	changesOf,
	commitOf,
	fastForward,
	isCommitIn,
	removeWorktree,
	resetTo,
	squash,
	tipOf,
} from "./git.ts";
import { landerWorktreeIn, worktreesFolderOf } from "./places.ts";
import { git, runCommand } from "./run.ts";

/** Why work can't go on: the reason in words, and the end of what the failed command printed. */
export type Problem = { readonly reason: string; readonly output: string };
/** What passed: the commit that was checked (`merged`), and the commit the target was at then (`mergedOn`). */
export type CheckResult = { readonly merged: string; readonly mergedOn: string } | Problem;

const problemWith = (reason: string, output = ""): Problem => ({ reason, output });
export const isProblem = (value: object): value is Problem => "reason" in value;

/**
 * The name under which a checked commit is kept until it has landed. No branch has it yet, and git deletes commits
 * after a while that nothing points to.
 */
export const checkedCommitRef = (task: string) => `refs/team/${task}`;

/**
 * Runs the project's setup commands in a new worktree, such as installing packages. Answers what went wrong with the
 * first that fails, else nothing. A command finds the project's own folder in `$TEAM_REPO`, for instance to copy
 * packages from there.
 */
export async function runSetup(
	{ setup, folder }: Pick<Settings, "setup" | "folder">,
	cwd: string,
	signal: AbortSignal | undefined,
): Promise<Problem | undefined> {
	for (const command of setup) {
		const ran = await runCommand(command, { cwd, signal, env: { TEAM_REPO: folder } });
		if (!ran.ok) return problemWith(`the setup command failed: ${command} (${ran.why})`, ran.output);
	}
	return undefined;
}

/**
 * Puts the lander's worktree on `commit`. One worktree serves all tasks, as setting one up can take minutes. It is made
 * anew only when it is missing or broken, or when the setup commands are others now.
 */
async function prepareWorktree(
	settings: Settings,
	worktree: string,
	commit: string,
	signal: AbortSignal | undefined,
): Promise<Problem | undefined> {
	// Written once the setup has gone through, with the commands that ran. Without this file the worktree counts as not
	// set up.
	const readyFile = `${worktree}.ready`;
	const setupCommands = JSON.stringify(settings.setup);
	if (existsSync(worktree) && existsSync(readyFile) && (await readFile(readyFile, "utf8")) === setupCommands) {
		try {
			await resetTo(worktree, commit, signal);
			return undefined;
		} catch {
			// The worktree is broken: it is made anew below.
			signal?.throwIfAborted();
		}
	}
	await rm(readyFile, { force: true });
	await removeWorktree(settings.folder, worktree);
	await addWorktree(settings.folder, { path: worktree, commit }, signal);
	const setupProblem = await runSetup(settings, worktree, signal);
	if (setupProblem !== undefined) return setupProblem;
	// The setup may have changed files that git tracks.
	await resetTo(worktree, commit, signal);
	await writeFile(readyFile, setupCommands);
	return undefined;
}

/** Puts a few words on the task for the Team page: what the lander is doing now. */
type ShowProgress = (what: string) => Promise<unknown>;

/** Makes the task one commit on top of its target and runs the checks on it. The target itself doesn't move. */
export async function mergeAndCheck(
	{ settings }: TeamRow,
	task: TaskRow,
	gitFolder: string,
	showProgress: ShowProgress,
	signal: AbortSignal | undefined,
): Promise<CheckResult> {
	const landerWorktree = landerWorktreeIn(worktreesFolderOf(gitFolder));
	const { target, commit } = task;
	const targetTip = await tipOf(settings.folder, target);
	await showProgress("preparing");
	const setupProblem = await prepareWorktree(settings, landerWorktree, targetTip, signal);
	if (setupProblem !== undefined) return setupProblem;
	await showProgress("merging");
	const squashed = await squash(landerWorktree, commit, task.message, signal);
	// An empty list of conflicts means that there was nothing left to merge.
	if ("conflicts" in squashed)
		return squashed.conflicts.length === 0
			? problemWith(`everything of it is on ${target} already`)
			: problemWith(
					`it conflicts with ${target} in ${squashed.conflicts.join(", ")}. Merge ${target} into your branch, resolve the conflicts, commit and submit again`,
				);
	const { commit: merged } = squashed;
	for (const [index, command] of settings.checks.entries()) {
		await showProgress(`${index + 1}/${settings.checks.length} ${command}`);
		const ran = await runCommand(command, { cwd: landerWorktree, signal, env: { TEAM_REPO: settings.folder } });
		if (!ran.ok) return problemWith(`the check failed: ${command} (${ran.why})`, ran.output);
		// What lands has to be what was checked, so a check may not change it.
		const changedFiles = await git(landerWorktree, ["status", "--porcelain", "--untracked-files=no"], signal);
		if (changedFiles !== "" || (await commitOf(landerWorktree, "HEAD")) !== merged)
			return problemWith(`the check changed tracked files: ${command}`, changedFiles);
	}
	// The lander's worktree goes on to the next task while a person thinks about this one, so the commit needs a name
	// that keeps it.
	await git(settings.folder, ["update-ref", checkedCommitRef(task.task), merged]);
	return { merged, mergedOn: targetTip };
}

/**
 * The files that landing the task would change, with their numbers of lines, for the question to a person. The first
 * command is a safeguard: nobody is asked about a commit that changes nothing.
 */
export async function filesToLand({ folder, merged, mergedOn, target }: TaskRow) {
	const listed = await git(folder, ["diff", "--name-only", mergedOn, merged]);
	if (listed === "") throw new Error("the commit to ask about changes nothing");
	const { files } = await changesOf(folder, merged, target);
	return files;
}

/**
 * Moves the target to the commit a person said yes to. Answers `behind` when that has to be checked once more first:
 * something else has landed since, or the lander's worktree is gone.
 */
export async function moveTarget(
	{ settings }: TeamRow,
	{ target, merged, mergedOn }: TaskRow,
	gitFolder: string,
): Promise<"landed" | "behind" | Problem> {
	const tip = await tipOf(settings.folder, target);
	// An earlier run may have moved the target and been cut off before it could store that.
	if (await isCommitIn(settings.folder, merged, tip)) return "landed";
	const landerWorktree = landerWorktreeIn(worktreesFolderOf(gitFolder));
	if (tip !== mergedOn || !existsSync(landerWorktree)) return "behind";
	// `fastForward` may take the commit from the lander's worktree, which has been used for other tasks since.
	await resetTo(landerWorktree, merged);
	const gitError = await fastForward(settings.folder, { landerWorktree, commit: merged, target });
	if (gitError === "") return "landed";
	if ((await tipOf(settings.folder, target)) !== tip) return "behind";
	// What git says of a person's file it would have to overwrite or remove. The rest, such as a lock, is about no file.
	if (!/would be (overwritten|removed) by merge|would lose untracked files/.test(gitError))
		return problemWith(
			`git refused to move ${target}. If its words name a lock, submit again; if the lock is still there then, or it is something else, tell a person what git says`,
			gitError,
		);
	return problemWith(
		`${target} could not be moved: files in the project's own folder that aren't committed are in the way. They are a person's: tell them which, and submit again once they are committed or gone`,
		gitError,
	);
}
