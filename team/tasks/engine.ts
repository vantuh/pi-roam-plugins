// What moves tasks on, on the server: a look each second at what is stored, and a job for each thing to do. A job reads its
// row anew and writes each step with the state it expects, so one that a crash or a reload cut off begins again where the
// row says.

import { existsSync } from "node:fs";
import {
	contribute,
	type FacetHost,
	type NativeWatchable,
	type PiRoamPrincipal,
	type Reference,
	type RequestId,
	reportError,
	type SessionId,
	sessionOf,
	sleep,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	makeWorkspace,
	OneThing,
	processLock,
	RequestOutcomeOf,
	ServerRuntime,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { OVER, type TaskState } from "../contract.ts";
import {
	addWorktree,
	aheadOf,
	baseRef,
	branchAt,
	changesOf,
	commitOf,
	commonOf,
	dropRef,
	ensureFeature,
	refOf,
	removeWorktree,
	tipOf,
	uncommitted,
} from "../landing/git.ts";
import { check, isRefusal, keptRef, move, type Refusal, setUp } from "../landing/lander.ts";
import { makeMr } from "../landing/merge-request.ts";
import { git } from "../landing/run.ts";
import { teamPlugin } from "../plugin.ts";
import { type Answer, type LandInput, LandRequest, type MrInput, MrRequest } from "../requests.ts";
import {
	ask,
	asksPeople,
	type Host,
	placeOf,
	type Root,
	rename,
	sessionNamed,
	setArchived,
	standings,
	takeBack,
	tell,
} from "../sessions/sessions.ts";
import {
	type MrRow,
	NO_SESSION,
	reportId,
	type TaskPatch,
	type TaskRow,
	type TeamRow,
	TeamStore,
} from "../store/store.ts";
import { close } from "./close.ts";

const LOOK = 1_000;
/** How long a job that failed waits before it is tried again. */
const AGAIN = 15_000;
/** How long a coordinator rests before Main hears that it stopped: somebody may be writing. */
const QUIET = 60_000;
/** How long a finished task's chat stays readable. */
const READABLE = 2 * 24 * 60 * 60_000;
/** The most files a question names. */
const FILES = 60;
const MANY = 1_000;

type Store = Reference<typeof TeamStore>;
type At = { readonly store: Store; readonly host: Host; readonly root: Root };

export function serveEngine(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, teamPlugin.id("engine"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			const jobs = new Map<string, Promise<void>>();
			/** Since when each coordinator rests. */
			const resting = new Map<string, number>();
			const start: Start = (key, fn, after) => {
				if (jobs.has(key) || (after !== undefined && jobs.has(after))) return;
				const { host } = runtime.value;
				const work = host
					.root(async (root) => fn({ store: await root.get(TeamStore, {}), host, root }), ctx)
					.catch(async (error) => {
						if (ctx.abortSignal?.aborted) return;
						reportError(`team: ${key}; tried again`, error, ctx);
						await sleep(AGAIN, ctx).catch(() => {});
					})
					.finally(() => jobs.delete(key));
				jobs.set(key, work);
			};
			while (!ctx.abortSignal?.aborted) {
				try {
					await runtime.value.host.root(
						async (root) =>
							look({ store: await root.get(TeamStore, {}), host: runtime.value.host, root }, start, resting),
						ctx,
					);
				} catch (error) {
					if (ctx.abortSignal?.aborted) return;
					reportError("team: looking at what is to do; tried again", error, ctx);
				}
				await sleep(LOOK, ctx).catch(() => {});
			}
		});
	});
}

/** Runs `fn` as job `key` unless it runs already, or `after` does. */
type Start = (key: string, fn: (at: At) => Promise<void>, after?: string) => void;

async function look(at: At, start: Start, resting: Map<string, number>): Promise<void> {
	const { store, root } = at;
	const teams = (await store.teams.all.page({}, MANY, root)).items;
	for (const report of await store.reports({}, root))
		start(`telling session ${report.session}`, async ({ store, root }) => {
			const place = report.session === NO_SESSION ? "gone" : await placeOf(report.session, root);
			// Main hears it once a person brings it back; a coordinator's task is over by then.
			if (place === "archived" && teams.some(({ main }) => main === report.session)) return;
			if (place === "live") await tell(report.session, report.id, report.text, root);
			await store.told({ id: report.id }, root);
		});
	for (const team of teams) {
		// Put away with its project: all of it rests until a person brings that back.
		if ((await placeOf(team.project, root)) !== "live") continue;
		const tasks = (await store.tasks.ofTeam.page({ team: team.team }, MANY, root)).items;
		for (const task of tasks) {
			const { task: id, state } = task;
			const starting = `starting task ${id}`;
			if (state === "starting") start(starting, (at) => startTask(at, team, id));
			if (state === "asking") start(`asking about task ${id}`, (at) => askToLand(at, team, id));
			if (OVER.includes(state) && task.cleaned === 0)
				start(`cleaning up task ${id}`, (at) => cleanUp(at, id), starting);
			if (task.cleaned === 1 && task.archived === 0 && Date.now() - task.changedAt > READABLE)
				start(`archiving task ${id}`, async ({ store, root }) => {
					if (task.session !== NO_SESSION) await setArchived(task.project, task.session, true, root);
					await store.patch({ task: id, from: [...OVER], set: { archived: 1 } }, root);
				});
		}
		if (tasks.some(({ state }) => LANDERS.includes(state)))
			start(`landing for team ${team.team}`, (at) => land(at, team.team));
		await endWaits(at, tasks);
		await watchStops(at, team, tasks, resting);
		for (const mr of await store.mrs({ team: team.team }, root))
			if (mr.state === "asking" || mr.state === "making")
				start(`the merge request of ${mr.branch}`, (at) => followMr(at, team, mr));
	}
}

// --- Starting ---------------------------------------------------------------------------------------------------------

const taskOf = async ({ store, root }: At, task: string): Promise<TaskRow | undefined> =>
	(await store.tasks.one.page({ task: task as TaskRow["task"] }, 1, root)).items[0];

async function startTask(at: At, team: TeamRow, id: string): Promise<void> {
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

async function makeCoordinator(team: TeamRow, { project, worktree }: TaskRow, name: string, root: Root) {
	// This device's one thing implements the machine interface.
	const machine = (await root.get(OneThing, { kind: ThisDevice.name })).thing.value as string as MachineId;
	const model = team.settings.models.coordinator;
	const input = {
		location: { kind: "folder", location: { machine, folder: worktree } },
		...(model && { model }),
	} as const;
	const by = { kind: "plugin", plugin: teamPlugin.name } as const;
	const things = await root.get(Things, {});
	return (await makeWorkspace(things, SessionWorkspace, { workspace: project, name, input, by }, root)).workspace;
}

// --- Landing ----------------------------------------------------------------------------------------------------------

const LANDERS: TaskState[] = ["approved", "queued", "checking"];

/** Runs `fn` as the only one that does `what` in the repository at `folder`: another project, or a run a reload cut off, may use the same one. */
async function withRepository<T>(
	what: string,
	folder: string,
	root: Root,
	fn: (common: string) => Promise<T>,
): Promise<T> {
	const common = await commonOf(folder);
	if (common === "") throw new Error(`${folder} is no git repository`);
	const lock = await processLock(`${teamPlugin.name}:${what}:${common}`, root);
	try {
		return await fn(common);
	} finally {
		await lock.release();
	}
}

/** Takes the tasks of a team to the lander, one after the other: what a person agreed to first. */
async function land(at: At, team: TeamRow["team"]): Promise<void> {
	const { store, root } = at;
	for (;;) {
		const now = (await store.teams.one.page({ team }, 1, root)).items[0];
		if (now === undefined) return;
		const tasks = (await store.tasks.ofTeam.page({ team }, MANY, root)).items;
		const next = LANDERS.flatMap((state) =>
			tasks.filter((task) => task.state === state).sort((a, b) => a.changedAt - b.changedAt),
		)[0];
		if (next === undefined) return;
		// Its own repository, though the project's settings name another one by now.
		const own = { ...now, settings: { ...now.settings, folder: next.folder } };
		try {
			await withRepository("land", next.folder, root, (common) => landOne(at, own, next, common));
		} catch (error) {
			if (root.abortSignal?.aborted) throw error;
			// Nothing that is tried again by itself: its coordinator hears it, and the next one's turn comes.
			const reason = error instanceof Error ? error.message : String(error);
			await refuse(at, next, { reason, output: "" });
		}
	}
}

/** Gives a submission back to its coordinator with the reason. */
async function refuse({ store, root }: At, row: TaskRow, { reason, output }: Refusal): Promise<void> {
	const text = `Your submission did not land on ${row.target}: ${reason}.${output && `\n\n${output}`}`;
	await store.patch(
		{
			task: row.task,
			from: LANDERS,
			set: { state: "working", detail: reason, merged: "", mergedOn: "" },
			reports: [{ id: reportId("refused", row.task, `${row.commit}${Date.now()}`), session: row.session, text }],
		},
		root,
	);
}

async function landOne(at: At, team: TeamRow, row: TaskRow, common: string): Promise<void> {
	const { store, root } = at;
	const { task, title, target } = row;
	const agreed = row.state === "approved";
	const patch = (set: TaskPatch, reports: { id: string; session: SessionId; text: string }[] = []) =>
		store.patch({ task, from: LANDERS, set, reports }, root);
	if (agreed) {
		const moved = await move(team, row, common);
		if (moved === "landed") {
			await dropRef(team.settings.folder, keptRef(task));
			const note = row.note === "" ? "" : `\n\nOnly for you, from its coordinator: ${row.note}`;
			await patch({ state: "landed", landed: row.merged, detail: "" }, [
				{
					id: reportId("landed", task),
					session: team.main,
					text: `The task "${title}" landed on ${target} as ${row.merged.slice(0, 10)}, with a person's yes.\n\nWhat they were told:\n${row.summary}${note}`,
				},
			]);
			return;
		}
		if (moved !== "behind") return refuse(at, row, moved);
	}
	const checked = await check(
		team,
		row,
		common,
		// What a person agreed to stays agreed to, though it is checked again on what landed since.
		(detail) => patch({ detail, ...(!agreed && { state: "checking" as const }) }),
		root.abortSignal,
	);
	if (isRefusal(checked)) return refuse(at, row, checked);
	const { merged, on: mergedOn } = checked;
	await patch({ merged, mergedOn, detail: "", ...(!agreed && { state: "asking" as const, request: "" }) });
}

/** How a request stands, as its raiser reads it. */
async function outcomeOf(request: string, root: Root) {
	const { outcome } = await root.get(RequestOutcomeOf, { request: request as RequestId });
	const { value } = outcome as NativeWatchable<{ kind: string; result?: unknown; answers?: readonly Said[] }>;
	if (value.kind === "open") return undefined;
	const said = value.answers?.[0];
	const by = said?.name || "Somebody";
	if (value.kind === "resolved") return { by, ...(value.result as Answer) };
	if (value.kind === "declined") return { by, yes: false, note: said?.why ?? "" };
	// Expired, closed or gone: nobody decided.
	return "nobody" as const;
}
type Said = { readonly name?: string; readonly why?: string };

async function askToLand(at: At, team: TeamRow, id: string): Promise<void> {
	const { store, host, root } = at;
	const row = await taskOf(at, id);
	if (row?.state !== "asking") return;
	const { task, title, target, session, merged, mergedOn, folder } = row;
	const { checks } = team.settings;
	if (row.request === "") {
		const listed = await git(folder, ["diff", "--name-only", mergedOn, merged]);
		if (listed === "") throw new Error("the commit to ask about changes nothing");
		const { files } = await changesOf(folder, merged, target);
		const sum = (of: "added" | "removed") => files.reduce((all, file) => all + file[of], 0);
		const input: LandInput = {
			title,
			target,
			summary: row.summary,
			message: row.message,
			files: files.slice(0, FILES).map(({ path, added, removed }) => ({ path, added, removed })),
			count: files.length,
			added: sum("added"),
			removed: sum("removed"),
			checks,
			diff: `git -C ${folder} show ${merged.slice(0, 10)}`,
		};
		const request = await ask(session, `land:${task}:${row.asked}`, { type: LandRequest.name, input }, host, root);
		await store.patch({ task, from: ["asking"], set: { request, asked: row.asked + 1 } }, root);
		return;
	}
	const answer = await outcomeOf(row.request, root);
	if (answer === undefined) return;
	if (answer === "nobody") return void (await store.patch({ task, from: ["asking"], set: { request: "" } }, root));
	const { by, yes, note } = answer;
	if (yes) {
		const reports =
			note === ""
				? []
				: [{ id: reportId("said", task, row.asked), session: team.main, text: yesText(row, by, note) }];
		await store.patch({ task, from: ["asking"], set: { state: "approved", request: "" }, reports }, root);
		return;
	}
	const text = `${by} doesn't want it merged yet${note === "" ? ", and didn't say why: ask them here" : `:\n\n${note}`}`;
	await store.patch(
		{
			task,
			from: ["asking"],
			set: { state: "working", request: "", detail: "", merged: "", mergedOn: "" },
			reports: [{ id: reportId("not-yet", task, row.asked), session, text }],
		},
		root,
	);
}

const yesText = ({ title }: TaskRow, by: string, note: string) =>
	`${by} said yes to merging "${title}" and added:\n\n${note}`;

// --- After ------------------------------------------------------------------------------------------------------------

/** Wakes the coordinators that waited for a task that is over. */
async function endWaits({ store, root }: At, tasks: readonly TaskRow[]): Promise<void> {
	for (const { task, waitsFor, session, state } of tasks) {
		if (waitsFor === "" || state !== "working") continue;
		const other = tasks.find((each) => each.task === waitsFor);
		if (other !== undefined && !OVER.includes(other.state)) continue;
		const became = other?.state === "landed" ? `landed on ${other.target}` : "won't land";
		const text = `You waited for the task "${other?.title ?? "?"}": it ${became}. Go on with yours${other?.state === "landed" ? `; merge ${other.target} into your branch if you build on it` : ""}.`;
		await store.patch(
			{
				task,
				from: ["working"],
				set: { waitsFor: "" },
				reports: [{ id: reportId("waited", task, waitsFor), session, text }],
			},
			root,
		);
	}
}

const failedRun = ({ run, reason }: SessionSummary) => run === "failed" && reason !== "reset";

/** Tells Main once of each coordinator that stopped with nothing under way. */
async function watchStops(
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

/** Takes a finished task's worktree away, once its session rests; nothing that isn't on the target is lost. */
async function cleanUp(at: At, id: string): Promise<void> {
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

async function followMr({ store, host, root }: At, team: TeamRow, row: MrRow): Promise<void> {
	const { mr, branch, base, title, description, folder, remote, commit } = row;
	const tellMain = (text: string) => [{ id: reportId("mr", mr), session: team.main, text }];
	if (row.state === "asking") {
		if (row.request === "") {
			const commits = (await aheadOf(folder, commit, await baseRef(folder, base, remote))).slice(0, FILES);
			const input: MrInput = { branch, base, title, description, commits };
			const request = await ask(team.main, `mr:${mr}`, { type: MrRequest.name, input }, host, root);
			await store.patchMr({ mr, from: "asking", set: { request } }, root);
			return;
		}
		const answer = await outcomeOf(row.request, root);
		if (answer === undefined) return;
		if (answer !== "nobody" && answer.yes)
			return void (await store.patchMr({ mr, from: "asking", set: { state: "making" } }, root));
		const why = answer === "nobody" ? "the question was closed" : answer.note || "they didn't say why";
		const text = `No merge request for ${branch}: ${why}. Nothing was pushed.`;
		await store.patchMr({ mr, from: "asking", set: { state: "refused" }, reports: tellMain(text) }, root);
		return;
	}
	const made = await makeMr(row, root.abortSignal);
	const set = { state: made.ok ? ("made" as const) : ("failed" as const), url: made.url };
	await store.patchMr({ mr, from: "making", set, reports: tellMain(made.said) }, root);
}
