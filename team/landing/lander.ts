// The lander: one task at a time per repository, by code alone. It makes the task one commit on its target in a worktree of
// its own, runs the project's checks on that, and moves the target only after a person's yes. Git's real state is read at
// each step, so a run cut off by a crash or a reload begins again without harm.

import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import type { Settings } from "../contract.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import { addWorktree, changesOf, commitOf, fastForward, isIn, removeWorktree, resetTo, squash, tipOf } from "./git.ts";
import { integrationIn, rootOf } from "./places.ts";
import { git, runCommand } from "./run.ts";

/** What the lander refuses, with the end of what a command printed. */
export type Refusal = { readonly reason: string; readonly output: string };
export type Checked = { readonly merged: string; readonly on: string } | Refusal;

const refusal = (reason: string, output = ""): Refusal => ({ reason, output });
export const isRefusal = (value: object): value is Refusal => "reason" in value;

/** The ref that keeps a checked commit until it landed. */
export const keptRef = (task: string) => `refs/team/${task}`;

/** Runs the setup commands of a new worktree; the first that fails, in words. */
export async function setUp(
	{ setup, folder }: Pick<Settings, "setup" | "folder">,
	cwd: string,
	signal: AbortSignal | undefined,
): Promise<Refusal | undefined> {
	for (const command of setup) {
		const ran = await runCommand(command, { cwd, signal, env: { TEAM_REPO: folder } });
		if (!ran.ok) return refusal(`the setup command failed: ${command} (${ran.why})`, ran.output);
	}
	return undefined;
}

/** Puts the lander's worktree on `commit`; made anew, and set up, when there is none or the setup changed. */
async function prepare(
	settings: Settings,
	integration: string,
	commit: string,
	signal: AbortSignal | undefined,
): Promise<Refusal | undefined> {
	const ready = `${integration}.ready`;
	const wanted = JSON.stringify(settings.setup);
	if (existsSync(integration) && existsSync(ready) && (await readFile(ready, "utf8")) === wanted) {
		try {
			await resetTo(integration, commit, signal);
			return undefined;
		} catch {
			// Not usable any more: made anew below.
			signal?.throwIfAborted();
		}
	}
	await rm(ready, { force: true });
	await removeWorktree(settings.folder, integration);
	await addWorktree(settings.folder, { path: integration, commit }, signal);
	const failed = await setUp(settings, integration, signal);
	if (failed !== undefined) return failed;
	await resetTo(integration, commit, signal);
	await writeFile(ready, wanted);
	return undefined;
}

type Step = (what: string) => Promise<unknown>;

/** Makes `task` one commit on its target and runs the checks on it. */
export async function check(
	{ settings }: TeamRow,
	task: TaskRow,
	common: string,
	step: Step,
	signal: AbortSignal | undefined,
): Promise<Checked> {
	const integration = integrationIn(rootOf(common));
	const { target, commit } = task;
	const on = await tipOf(settings.folder, target);
	await step("preparing");
	const unprepared = await prepare(settings, integration, on, signal);
	if (unprepared !== undefined) return unprepared;
	await step("merging");
	const made = await squash(integration, commit, task.message, signal);
	if ("conflicts" in made)
		return made.conflicts.length === 0
			? refusal(`everything of it is on ${target} already`)
			: refusal(
					`it conflicts with ${target} in ${made.conflicts.join(", ")}. Merge ${target} into your branch, resolve the conflicts, commit and submit again`,
				);
	const { commit: merged } = made;
	for (const [at, command] of settings.checks.entries()) {
		await step(`${at + 1}/${settings.checks.length} ${command}`);
		const ran = await runCommand(command, { cwd: integration, signal, env: { TEAM_REPO: settings.folder } });
		if (!ran.ok) return refusal(`the check failed: ${command} (${ran.why})`, ran.output);
		const changed = await git(integration, ["status", "--porcelain", "--untracked-files=no"], signal);
		if (changed !== "" || (await commitOf(integration, "HEAD")) !== merged)
			return refusal(`the check changed tracked files: ${command}`, changed);
	}
	// Kept by a ref: the lander's worktree goes on to the next task while a person thinks.
	await git(settings.folder, ["update-ref", keptRef(task.task), merged]);
	return { merged, on };
}

/** The files the checked commit of a task changes, for the question to a person. */
export async function filesToLand({ folder, merged, mergedOn, target }: TaskRow) {
	const listed = await git(folder, ["diff", "--name-only", mergedOn, merged]);
	if (listed === "") throw new Error("the commit to ask about changes nothing");
	const { files } = await changesOf(folder, merged, target);
	return files;
}

/** Moves the target to what a person agreed to; `behind`: the target moved since the checks, which have to run again. */
export async function move(
	{ settings }: TeamRow,
	{ target, merged, mergedOn }: TaskRow,
	common: string,
): Promise<"landed" | "behind" | Refusal> {
	const tip = await tipOf(settings.folder, target);
	// Moved already, by a run that was cut off before it could say so.
	if (await isIn(settings.folder, merged, tip)) return "landed";
	const integration = integrationIn(rootOf(common));
	if (tip !== mergedOn || !existsSync(integration)) return "behind";
	await resetTo(integration, merged);
	const why = await fastForward(settings.folder, { integration, commit: merged, target });
	if (why === "") return "landed";
	if ((await tipOf(settings.folder, target)) !== tip) return "behind";
	return refusal(
		`${target} could not be moved: files in the project's own folder that aren't committed are in the way. They are a person's: tell them which, and submit again once they are committed or gone`,
		why,
	);
}
