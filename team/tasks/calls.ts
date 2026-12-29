// What the team's agents ask of the server. Who asks comes from the link: Main is the session the team keeps, a coordinator
// the session of one of its tasks. The rules that matter hold here, not in a prompt: only Main hands out work and writes the
// memory, and no code lands that a reviewer hasn't read.

import { join } from "node:path";
import {
	type Ctx,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import { type Finding, OVER, type Settings, type SettingsChange, type TaskId, type TeamId } from "../contract.ts";
import {
	aheadOf,
	baseRef,
	branchAt,
	changesOf,
	codeOf,
	commitOf,
	commonOf,
	isBranchName,
	refOf,
	uncommitted,
} from "../landing/git.ts";
import { featureBranch, rootOf, slugOf } from "../landing/places.ts";
import { messages } from "../messages.ts";
import { asksPeople, type Host, stopRun } from "../sessions/sessions.ts";
import { newId, type Review, type TaskRow, type TeamRow, type TeamStore } from "../store/store.ts";
import { close } from "./close.ts";

type Root = Ctx<PiRoamPrincipal>;
type Store = Reference<typeof TeamStore>;

/** Who calls, and what with. */
export type Call = {
	readonly team: TeamId;
	readonly session: SessionId;
	readonly store: Store;
	readonly host: Host;
	readonly root: Root;
};

const refused = (why: string) => invalid("args", `team: ${why}`);
const MANY = 1_000;

export async function teamOf({ store, team, root }: Pick<Call, "store" | "team" | "root">): Promise<TeamRow> {
	const [row] = (await store.teams.one.page({ team }, 1, root)).items;
	if (row === undefined) throw refused("this team is gone");
	return row;
}

export async function asMain(call: Call): Promise<TeamRow> {
	const row = await teamOf(call);
	if (row.main !== call.session) throw forbidden("team: only Main does this");
	return row;
}

const tasksOf = async ({ store, team, root }: Call) => (await store.tasks.ofTeam.page({ team }, MANY, root)).items;

/** The task `session` coordinates. */
async function ownTask({ store, session, team, root }: Call): Promise<TaskRow> {
	const [row] = (await store.tasks.ofSession.page({ session }, 1, root)).items;
	if (row === undefined || row.team !== team) throw forbidden("team: only a task's coordinator does this");
	return row;
}

/** Refuses settings the repository can't follow. */
export async function checkSettings(settings: Settings): Promise<void> {
	const { folder, mode, target, base, pattern } = settings;
	if (folder === "") throw invalid("args", "team: no folder is set", { message: messages.message("noFolder") });
	if ((await commonOf(folder)) === "")
		throw invalid("args", `team: ${folder} is no git repository`, {
			message: messages.message("noRepository", folder),
		});
	if (mode === "main" && (await commitOf(folder, refOf(target))) === "")
		throw invalid("args", `team: there is no branch ${target}`, { message: messages.message("noBranch", target) });
	if (mode === "feature") {
		if (!pattern.includes("{name}") || !(await isBranchName(folder, featureBranch(pattern, "a"))))
			throw invalid("args", `team: ${pattern} makes no branch names`, { message: messages.message("badPattern") });
		const known = [refOf(base), `refs/remotes/${settings.remote}/${base}`];
		if ((await Promise.all(known.map((ref) => commitOf(folder, ref)))).every((commit) => commit === ""))
			throw invalid("args", `team: there is no branch ${base}`, { message: messages.message("noBranch", base) });
	}
}

export async function change({ store, team, root }: Pick<Call, "store" | "team" | "root">, change: SettingsChange) {
	const { settings } = await teamOf({ store, team, root });
	const next = { ...settings, ...change, models: settings.models };
	const { models: _, ...landing } = change;
	if (Object.keys(landing).length > 0) await checkSettings(next);
	return store.change({ team, change }, root);
}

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

/** Task `task` for Main, or the caller's own. */
async function named(call: Call, task: TaskId | undefined): Promise<{ row: TaskRow; byMain: boolean }> {
	const { main } = await teamOf(call);
	if (main !== call.session) {
		const row = await ownTask(call);
		if (task !== undefined && task !== row.task) throw forbidden("team: a coordinator speaks for its own task alone");
		return { row, byMain: false };
	}
	const row = (await tasksOf(call)).find((each) => each.task === task);
	if (row === undefined) throw refused(`there is no task ${task ?? "(name it)"}`);
	return { row, byMain: true };
}

export async function waitFor(call: Call, { task, other }: { task?: TaskId; other: TaskId }): Promise<string> {
	const { row } = await named(call, task);
	const tasks = await tasksOf(call);
	const target = tasks.find((each) => each.task === other);
	if (target === undefined) throw refused(`there is no task ${other}`);
	if (OVER.includes(target.state)) return `"${target.title}" is over (${target.state}): there is nothing to wait for.`;
	for (let at: TaskRow | undefined = target; at !== undefined; ) {
		if (at.task === row.task) throw refused("the two would wait for each other");
		const next: string = at.waitsFor;
		at = tasks.find((each) => each.task === next);
	}
	const set = { waitsFor: other, stopped: "" };
	const { done } = await call.store.patch({ task: row.task, from: ["starting", "working"], set }, call.root);
	if (done === 0) throw refused(`"${row.title}" is ${row.state}: it doesn't wait for anything of its own`);
	return `"${row.title}" waits for "${target.title}" and is woken once that is over. End your turn.`;
}

export async function conclude(call: Call, { task, note }: { task?: TaskId; note: string }): Promise<string> {
	const { row, byMain } = await named(call, task);
	const { main } = await teamOf(call);
	const text = `The task "${row.title}" was concluded without a landing. Its coordinator's words:\n\n${note}`;
	await close(call, row, byMain ? "" : text, main);
	if (byMain) await stopRun(row.session, call.root);
	return byMain
		? `"${row.title}" is ended. What it committed and didn't land stays on its git branch.`
		: "Concluded, and Main hears it. End your turn.";
}

/** How many reviews with a P0 or P1 in a row send the coordinator to a person. */
const ROUNDS = 3;
const blocking = (findings: readonly Finding[]) =>
	findings.filter(({ severity }) => severity === "P0" || severity === "P1");

/** Why code named `code` may not land yet by its `reviews`; empty when it may. */
export function reviewGate(code: string, commit: string, target: string, reviews: readonly Review[]): string {
	if (code === "") return "";
	const last = reviews.at(-1);
	const how = (range: string, extra = "") =>
		`Have a reviewer read ${range}${extra}: \`role({ role: "reviewer", task })\`, then spawn it. It records its verdict itself. Then submit again.`;
	if (last === undefined) return `code changed and nobody reviewed it. ${how(`${target}...${commit.slice(0, 10)}`)}`;
	const open = blocking(last.findings);
	const rounds = reviews.length - 1 - reviews.findLastIndex(({ findings }) => blocking(findings).length === 0);
	if (open.length > 0 && rounds >= ROUNDS)
		return `${rounds} reviews in a row found something that blocks. Stop patching: ask a person here how to go on, with what the reviews found and a smaller design you would pick.`;
	if (last.code === code && open.length === 0) return "";
	if (last.code === code)
		return `the last review found ${open.length} that block (${open.map(({ severity, file }) => `${severity} ${file}`).join(", ")}). Fix them, commit, and have the fix reviewed; where you are sure one is wrong, give the reviewer your evidence and have it look again.`;
	const extra =
		open.length > 0 ? ", and whether that settles the last review's findings, which you name in the task" : "";
	return `the code changed since it was reviewed at ${last.commit.slice(0, 10)}. ${how(`only what changed since, ${last.commit.slice(0, 10)}..${commit.slice(0, 10)}`, extra)}`;
}

export async function submit(
	call: Call,
	{ message, summary, note = "" }: { message: string; summary: string; note?: string },
): Promise<string> {
	const row = await ownTask(call);
	const { task, state, worktree, target, gitBranch } = row;
	if (state !== "working") throw refused(`this task is ${state}: there is nothing to submit now`);
	const on = await branchAt(worktree);
	if (on !== gitBranch) throw refused(`your worktree is on ${on}, not on ${gitBranch}`);
	const left = await uncommitted(worktree);
	if (left !== "") throw refused(`not everything is committed:\n${left}`);
	const commit = await commitOf(worktree, "HEAD");
	const { files } = await changesOf(worktree, commit, target);
	if (files.length === 0) throw refused("your branch changes nothing. End a task without a change with `conclude`");
	const why = reviewGate(
		await codeOf(worktree, commit, target),
		commit,
		target,
		await call.store.reviews({ task }, call.root),
	);
	if (why !== "") throw refused(why);
	const set = {
		state: "queued" as const,
		commit,
		message: message.trim(),
		summary,
		note,
		detail: "",
		stopped: "",
		waitsFor: "",
	};
	await call.store.patch({ task, from: ["working"], set }, call.root);
	return `Handed to the lander: it merges ${commit.slice(0, 10)} into ${target}, runs the checks, and then asks the person here. End your turn; you hear if it doesn't land.`;
}

/** Records what a reviewer found. */
export async function verdict(
	call: Call,
	{ commit: given, findings }: { commit: string; findings: readonly Finding[] },
): Promise<string> {
	const { task, state, worktree, target } = await ownTask(call);
	if (OVER.includes(state)) throw refused("this task is over");
	const commit = await commitOf(worktree, given);
	if (commit === "") throw refused(`there is no commit ${given} in this worktree`);
	const code = await codeOf(worktree, commit, target);
	await call.store.addReview({ task, commit, code, findings: [...findings] }, call.root);
	const open = blocking(findings).length;
	return `Recorded for ${commit.slice(0, 10)}: ${findings.length} findings, ${open} of them blocking. Now answer with them.`;
}

export async function proposeMr(
	call: Call,
	{ feature, title, description }: { feature: string; title: string; description: string },
): Promise<string> {
	const { settings, team } = await asMain(call);
	const { mode, folder, pattern, base } = settings;
	if (mode !== "feature") throw refused("tasks here land on one branch: there is no merge request to open");
	const branch = featureBranch(pattern, feature);
	if ((await commitOf(folder, refOf(branch))) === "") throw refused(`there is no feature branch ${branch}`);
	const open = (await tasksOf(call)).filter((row) => row.target === branch && !OVER.includes(row.state));
	if (open.length > 0) throw refused(`still at work on ${branch}: ${open.map((row) => `"${row.title}"`).join(", ")}`);
	const asked = (await call.store.mrs({ team }, call.root)).find(
		(mr) => mr.branch === branch && (mr.state === "asking" || mr.state === "making"),
	);
	if (asked !== undefined) return "A person is asked about this one already.";
	if ((await aheadOf(folder, refOf(branch), await baseRef(folder, base, settings.remote))).length === 0)
		throw refused(`${branch} has nothing that ${base} hasn't`);
	const commit = await commitOf(folder, refOf(branch));
	const { remote } = settings;
	await call.store.addMr({ mr: newId(), team, branch, base, title, description, folder, remote, commit }, call.root);
	return "A person is asked here whether to push it and open the merge request. End your turn; you hear what came of it.";
}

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
