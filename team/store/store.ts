// The team's store: each team with its settings and Main's session, its tasks, reviews and memory, the merge requests it
// asks about, and what sessions are yet to be told. Server code of this plugin only: it checks no caller.

import {
	arr,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	inArray,
	int,
	invalid,
	json,
	method,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	uuidv7,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	DEFAULTS,
	Finding,
	Memory,
	type MemoryKind,
	MemoryLine,
	MemoryOp,
	OVER,
	Settings,
	SettingsChange,
	Task,
	TaskId,
	TaskState,
	TeamId,
} from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { applied } from "./memory.ts";

export const NO_SESSION = "" as SessionId;

const TeamRow = obj({ team: TeamId, project: WorkspaceId, main: SessionId, settings: Settings });
export type TeamRow = Static<typeof TeamRow>;

const TASK = {
	task: TaskId,
	team: TeamId,
	project: WorkspaceId,
	title: str(),
	prompt: str(),
	/** The tool call that started it: the same call again starts nothing more. */
	call: str(),
	state: TaskState,
	session: SessionId,
	folder: str(),
	target: str(),
	/** The feature's base branch, empty where tasks land on one branch. */
	base: str(),
	gitBranch: str(),
	worktree: str(),
	/** Its worktree is there and set up. */
	prepared: int(),
	detail: str(),
	stopped: str(),
	/** Its submission: the commit, and what the coordinator wrote about it. */
	commit: str(),
	message: str(),
	summary: str(),
	note: str(),
	/** The commit the lander made of it, and the target's tip it was checked on. */
	merged: str(),
	mergedOn: str(),
	/** The question to a person that is open, and how many were asked. */
	request: str(),
	asked: int(),
	landed: str(),
	waitsFor: str(),
	/** Its worktree is gone, or kept for good. */
	cleaned: int(),
	archived: int(),
	startedAt: EpochMs,
	changedAt: EpochMs,
};
export const TaskRow = obj(TASK);
export type TaskRow = Static<typeof TaskRow>;

const TaskPatch = obj({
	state: opt(TASK.state),
	session: opt(TASK.session),
	target: opt(TASK.target),
	prepared: opt(TASK.prepared),
	detail: opt(TASK.detail),
	stopped: opt(TASK.stopped),
	commit: opt(TASK.commit),
	message: opt(TASK.message),
	summary: opt(TASK.summary),
	note: opt(TASK.note),
	merged: opt(TASK.merged),
	mergedOn: opt(TASK.mergedOn),
	request: opt(TASK.request),
	asked: opt(TASK.asked),
	landed: opt(TASK.landed),
	waitsFor: opt(TASK.waitsFor),
	cleaned: opt(TASK.cleaned),
	archived: opt(TASK.archived),
});
export type TaskPatch = Static<typeof TaskPatch>;

/** Words for a session, which wake it. */
const Report = obj({ id: str(), session: SessionId, text: str() });
export type Report = Static<typeof Report>;

const REVIEW = { task: TaskId, at: int(), commit: str(), code: str(), findings: arr(Finding) };
const Review = obj(REVIEW);
export type Review = Static<typeof Review>;

const MR = {
	mr: str(),
	team: TeamId,
	branch: str(),
	base: str(),
	title: str(),
	description: str(),
	state: oneOf("asking", "making", "made", "failed", "refused"),
	request: str(),
	url: str(),
	/** The repository and its remote, and the branch's tip the person is asked about: only that is pushed. */
	folder: str(),
	remote: str(),
	commit: str(),
};
export const MrRow = obj(MR);
export type MrRow = Static<typeof MrRow>;

const Teams = teamPlugin.table("teams", {
	version: 1,
	columns: { team: TeamId, project: WorkspaceId, main: SessionId, settings: json(Settings, { version: 1 }) },
	key: ["team"],
	indexes: { by_main: ["main", "team"] },
});
const Tasks = teamPlugin.table("tasks", {
	version: 1,
	columns: { ...TASK, state: str<TaskState>() },
	key: ["task"],
	indexes: { by_team: ["team", "task"], by_session: ["session", "task"] },
});
const Reviews = teamPlugin.table("reviews", {
	version: 1,
	columns: { ...REVIEW, findings: json(arr(Finding), { version: 1 }) },
	key: ["task", "at"],
});
const Memories = teamPlugin.table("memories", {
	version: 1,
	columns: { team: TeamId, slug: str(), kind: str<MemoryKind>(), line: str(), body: str(), updated: EpochMs },
	key: ["team", "slug"],
});
const Reports = teamPlugin.table("reports", {
	version: 1,
	columns: { id: str(), session: SessionId, text: str() },
	key: ["id"],
});
const Mrs = teamPlugin.table("mrs", {
	version: 1,
	columns: { ...MR, state: str<MrRow["state"]>() },
	key: ["mr"],
	indexes: { by_team: ["team", "mr"] },
});

const OfTeam = obj({ team: TeamId });
const NewTask = obj({
	task: TASK.task,
	team: TASK.team,
	project: TASK.project,
	title: TASK.title,
	prompt: TASK.prompt,
	call: TASK.call,
	folder: TASK.folder,
	target: TASK.target,
	base: TASK.base,
	gitBranch: TASK.gitBranch,
	worktree: TASK.worktree,
});

export const TeamStore = teamPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		teams: queries(TeamRow, { one: OfTeam, all: obj({}) }),
		tasks: queries(TaskRow, { ofTeam: OfTeam, ofSession: obj({ session: SessionId }), one: obj({ task: TaskId }) }),
		/** The same as everyone who sees the team gets them. */
		shown: queries(Task, { ofTeam: OfTeam }),
		memory: queries(MemoryLine, { ofTeam: OfTeam }),
		addTeam: method(obj({ team: TeamId, project: WorkspaceId, folder: str() })),
		setMain: method(obj({ team: TeamId, main: SessionId })),
		change: method(obj({ team: TeamId, change: SettingsChange }), Settings),
		addTask: method(NewTask, TaskId),
		/** Changes a task that is in one of `from`, and tells `reports` with it, or does nothing; whether it did. */
		patch: method(
			obj({ task: TaskId, from: arr(TaskState), set: TaskPatch, reports: opt(arr(Report)) }),
			obj({ done: int() }),
		),
		addReview: method(obj({ task: TaskId, commit: str(), code: str(), findings: arr(Finding) })),
		reviews: method(obj({ task: TaskId }), arr(Review)),
		remember: method(obj({ team: TeamId, ops: arr(MemoryOp) }), str()),
		readMemories: method(obj({ team: TeamId, slugs: arr(str()) }), arr(Memory)),
		reports: method(obj({}), arr(Report)),
		told: method(obj({ id: str() })),
		addMr: method(
			obj({
				mr: MR.mr,
				team: MR.team,
				branch: MR.branch,
				base: MR.base,
				title: MR.title,
				description: MR.description,
				folder: MR.folder,
				remote: MR.remote,
				commit: MR.commit,
			}),
		),
		patchMr: method(
			obj({
				mr: str(),
				from: MR.state,
				set: obj({ state: opt(MR.state), request: opt(str()), url: opt(str()) }),
				reports: opt(arr(Report)),
			}),
		),
		mrs: method(OfTeam, arr(MrRow)),
		clear: method(OfTeam),
		/** Session `session` is gone for good. */
		sessionGone: method(obj({ session: SessionId })),
	},
});

/** A setting given as nothing goes; one left out stays. */
const merged = (now: Settings, { models, ...change }: SettingsChange): Settings => ({
	...now,
	...change,
	models: { ...now.models, ...models },
});

const TASK_COLUMNS = Object.keys(TASK) as (keyof TaskRow)[];
const SHOWN = [
	"task",
	"title",
	"state",
	"session",
	"target",
	"gitBranch",
	"detail",
	"stopped",
	"landed",
	"waitsFor",
	"startedAt",
	"changedAt",
] as const satisfies readonly (keyof Task)[];

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TeamStore, (_params, self) => {
		const teams = self.table(Teams);
		const tasks = self.table(Tasks);
		const reviews = self.table(Reviews);
		const memories = self.table(Memories);
		const reports = self.table(Reports);
		const mrs = self.table(Mrs);
		const ofTeam = (team: TeamId) =>
			query(Memories)
				.where((row) => eq(row.team, team))
				.orderBy((row) => row.slug);
		const newestOf = (team: TeamId) =>
			query(Tasks)
				.where((row) => eq(row.team, team))
				.orderBy((row) => row.task, "desc");
		return {
			teams: self.queries(
				teams,
				{ map: (row) => row, reads: ["team", "project", "main", "settings"] },
				// The key.
				{
					one: ({ team }: Static<typeof OfTeam>) => query(Teams).where((row) => eq(row.team, team)),
					all: (_args: Record<never, never>) => query(Teams),
				},
			),
			tasks: self.queries(
				tasks,
				{ map: (row) => row as TaskRow, reads: TASK_COLUMNS },
				{
					// `by_team`, `by_session`, the key: each the newest first.
					ofTeam: ({ team }) => newestOf(team),
					ofSession: ({ session }) =>
						query(Tasks)
							.where((row) => eq(row.session, session))
							.orderBy((row) => row.task, "desc"),
					one: ({ task }) => query(Tasks).where((row) => eq(row.task, task)),
				},
			),
			shown: self.queries(
				tasks,
				{
					map: (row) => Object.fromEntries(SHOWN.map((column) => [column, row[column]])) as Task,
					reads: [...SHOWN],
				},
				{ ofTeam: ({ team }) => newestOf(team) },
			),
			memory: self.queries(
				memories,
				{
					map: ({ slug, kind, line, updated }) => ({ slug, kind, line, updated }),
					reads: ["slug", "kind", "line", "updated"],
				},
				// The key: the team fixed, by slug.
				{ ofTeam: ({ team }) => ofTeam(team) },
			),
			addTeam: ({ team, project, folder }, ctx) =>
				self.tx(async (tx) => {
					tx.put(teams, { team, project, main: NO_SESSION, settings: { ...DEFAULTS, folder } });
					return null;
				}, ctx),
			setMain: ({ team, main }, ctx) =>
				self.tx(async (tx) => {
					tx.update(teams, { team }, { main });
					return null;
				}, ctx),
			change: ({ team, change }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(teams, { team });
					if (row === undefined) throw invalid("args", `team: no team ${team}`);
					const settings = merged(row.settings, change);
					tx.update(teams, { team }, { settings });
					return settings;
				}, ctx),
			addTask: (made, ctx) =>
				self.tx(async (tx) => {
					// Called again after a restart, or by a script run anew.
					for await (const row of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.team, made.team)),
					))
						if (row.call === made.call) return row.task;
					const now = epochNow();
					tx.put(tasks, {
						...made,
						state: "starting",
						session: NO_SESSION,
						prepared: 0,
						detail: "",
						stopped: "",
						commit: "",
						message: "",
						summary: "",
						note: "",
						merged: "",
						mergedOn: "",
						request: "",
						asked: 0,
						landed: "",
						waitsFor: "",
						cleaned: 0,
						archived: 0,
						startedAt: now,
						changedAt: now,
					});
					return made.task;
				}, ctx),
			patch: ({ task, from, set, reports: told = [] }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { task });
					if (row === undefined || !from.includes(row.state)) return { done: 0 };
					const moved = set.state !== undefined && set.state !== row.state;
					tx.update(tasks, { task }, { ...set, ...(moved && { changedAt: epochNow() }) });
					for (const report of told) tx.put(reports, report);
					return { done: 1 };
				}, ctx),
			addReview: ({ task, commit, code, findings }, ctx) =>
				self.tx(async (tx) => {
					tx.put(reviews, { task, at: epochNow(), commit, code, findings });
					return null;
				}, ctx),
			reviews: ({ task }, ctx) =>
				self.tx(async (tx) => {
					const found: Review[] = [];
					for await (const row of tx.rows(
						reviews,
						query(Reviews).where((row) => eq(row.task, task)),
					))
						found.push(row);
					return found.sort((a, b) => a.at - b.at);
				}, ctx),
			remember: ({ team, ops }, ctx) =>
				self.tx(async (tx) => {
					const before = new Map<string, Memory>();
					for await (const { team: _, ...memory } of tx.rows(memories, ofTeam(team)))
						before.set(memory.slug, memory);
					const { memories: after, said } = applied(before, ops, epochNow());
					for (const slug of before.keys()) if (!after.has(slug)) tx.delete(memories, { team, slug });
					for (const [slug, memory] of after)
						if (before.get(slug) !== memory) tx.put(memories, { team, ...memory });
					return said;
				}, ctx),
			readMemories: ({ team, slugs }, ctx) =>
				self.tx(async (tx) => {
					const found: Memory[] = [];
					for await (const { team: _, ...memory } of tx.rows(memories, ofTeam(team)))
						if (slugs.includes(memory.slug)) found.push(memory);
					return found;
				}, ctx),
			reports: (_args, ctx) =>
				self.tx(async (tx) => {
					const found: Report[] = [];
					for await (const row of tx.rows(reports, query(Reports))) found.push(row);
					return found;
				}, ctx),
			told: ({ id }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(reports, { id });
					return null;
				}, ctx),
			addMr: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(mrs, { ...row, state: "asking", request: "", url: "" });
					return null;
				}, ctx),
			patchMr: ({ mr, from, set, reports: told = [] }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(mrs, { mr }))?.state !== from) return null;
					tx.update(mrs, { mr }, set);
					for (const report of told) tx.put(reports, report);
					return null;
				}, ctx),
			mrs: ({ team }, ctx) =>
				self.tx(async (tx) => {
					const found: MrRow[] = [];
					for await (const row of tx.rows(
						mrs,
						query(Mrs).where((row) => eq(row.team, team)),
					))
						found.push(row as MrRow);
					return found;
				}, ctx),
			clear: ({ team }, ctx) =>
				self.tx(async (tx) => {
					const own: TaskId[] = [];
					for await (const { task } of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.team, team)),
					))
						own.push(task);
					if (own.length > 0) tx.deleteWhere(reviews, (row) => inArray(row.task, own));
					tx.deleteWhere(tasks, (row) => eq(row.team, team));
					tx.deleteWhere(memories, (row) => eq(row.team, team));
					tx.deleteWhere(mrs, (row) => eq(row.team, team));
					tx.delete(teams, { team });
					return null;
				}, ctx),
			sessionGone: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const open: TaskRow[] = [];
					for await (const row of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.session, session)),
					))
						open.push(row as TaskRow);
					for (const { task, state } of open)
						tx.update(
							tasks,
							{ task },
							{
								session: NO_SESSION,
								archived: 1,
								...(!OVER.includes(state) && { state: "closed", detail: "its session was deleted" }),
							},
						);
					tx.updateWhere(teams, (row) => eq(row.main, session), { main: NO_SESSION });
					tx.deleteWhere(reports, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}

/** A new id: a later one sorts after an earlier one. */
export const newId = () => uuidv7();

/** The id of something a session is told, the same each time it is told. */
export const reportId = (what: string, task: string, more: string | number = "") => `${what}:${task}:${more}`;
