// The team's store: every query of its tables (`tables.ts`) and every write to them. `self.tx` makes each write whole:
// all of it happens, or nothing. Only the server's code gets here, and no caller is checked: that has to be done before
// (`../tasks/caller.ts`).

import {
	arr,
	epochNow,
	eq,
	type FacetHost,
	inArray,
	int,
	invalid,
	method,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	type Reference,
	SessionId,
	type Static,
	str,
	uuidv7,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_SETTINGS,
	FINAL_STATES,
	Finding,
	Memory,
	MemoryLine,
	MemoryOp,
	Settings,
	SettingsChange,
	Task,
	TaskId,
	TaskState,
	TeamId,
} from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { applyMemoryOps } from "./memory.ts";
import {
	MERGE_REQUEST_COLUMNS,
	Memories,
	MergeRequestRow,
	MergeRequests,
	NO_SESSION,
	Report,
	Reports,
	Review,
	Reviews,
	TASK_COLUMNS,
	TaskPatch,
	TaskRow,
	Tasks,
	TeamRow,
	Teams,
} from "./tables.ts";

const OfTeam = obj({ team: TeamId });
/** What has to be known to start a task; the other columns begin empty. */
const NewTask = obj({
	task: TASK_COLUMNS.task,
	team: TASK_COLUMNS.team,
	project: TASK_COLUMNS.project,
	title: TASK_COLUMNS.title,
	prompt: TASK_COLUMNS.prompt,
	call: TASK_COLUMNS.call,
	folder: TASK_COLUMNS.folder,
	target: TASK_COLUMNS.target,
	base: TASK_COLUMNS.base,
	gitBranch: TASK_COLUMNS.gitBranch,
	worktree: TASK_COLUMNS.worktree,
	board: TASK_COLUMNS.board,
	card: TASK_COLUMNS.card,
});

/** What can be asked of the store. First the queries, which `server.ts` can also follow live, then the methods. */
export const TeamStore = teamPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		teams: queries(TeamRow, { one: OfTeam, all: obj({}) }),
		tasks: queries(TaskRow, { ofTeam: OfTeam, ofSession: obj({ session: SessionId }), one: obj({ task: TaskId }) }),
		/** The same tasks with only the columns people get to see (`SHOWN_COLUMNS`). */
		shown: queries(Task, { ofTeam: OfTeam }),
		memory: queries(MemoryLine, { ofTeam: OfTeam }),
		addTeam: method(obj({ team: TeamId, project: WorkspaceId, folder: str() })),
		setMain: method(obj({ team: TeamId, main: SessionId })),
		change: method(obj({ team: TeamId, change: SettingsChange }), Settings),
		addTask: method(NewTask, TaskId),
		/**
		 * Changes a task, but only while it is in one of the states `from`, so that nobody works on from a state that has
		 * passed. The reports are stored in the same write. Answers `done: 1`, or `done: 0` when nothing was changed.
		 */
		patch: method(
			obj({ task: TaskId, from: arr(TaskState), set: TaskPatch, reports: opt(arr(Report)) }),
			obj({ done: int() }),
		),
		addReview: method(obj({ task: TaskId, commit: str(), code: str(), findings: arr(Finding) })),
		reviews: method(obj({ task: TaskId }), arr(Review)),
		remember: method(obj({ team: TeamId, ops: arr(MemoryOp) }), str()),
		readMemories: method(obj({ team: TeamId, slugs: arr(str()) }), arr(Memory)),
		/** The reports not sent yet, and `told`, which deletes one once it is sent. */
		reports: method(obj({}), arr(Report)),
		told: method(obj({ id: str() })),
		addMr: method(
			obj({
				mr: MERGE_REQUEST_COLUMNS.mr,
				team: MERGE_REQUEST_COLUMNS.team,
				branch: MERGE_REQUEST_COLUMNS.branch,
				base: MERGE_REQUEST_COLUMNS.base,
				title: MERGE_REQUEST_COLUMNS.title,
				description: MERGE_REQUEST_COLUMNS.description,
				folder: MERGE_REQUEST_COLUMNS.folder,
				remote: MERGE_REQUEST_COLUMNS.remote,
				commit: MERGE_REQUEST_COLUMNS.commit,
			}),
		),
		patchMr: method(
			obj({
				mr: str(),
				from: MERGE_REQUEST_COLUMNS.state,
				set: obj({ state: opt(MERGE_REQUEST_COLUMNS.state), request: opt(str()), url: opt(str()) }),
				reports: opt(arr(Report)),
			}),
		),
		mrs: method(OfTeam, arr(MergeRequestRow)),
		clear: method(OfTeam),
		/** A session was deleted for good: its task is closed, or its team has no Main any more. */
		sessionGone: method(obj({ session: SessionId })),
	},
});

export type Store = Reference<typeof TeamStore>;

/**
 * The settings after a change: a field that is left out stays as it was. Of the models only those of the roles named
 * change, and `null` takes one away.
 */
const withChange = (settings: Settings, { models, ...change }: SettingsChange): Settings => ({
	...settings,
	...change,
	models: Object.fromEntries(
		Object.entries({ ...settings.models, ...models }).filter(([, model]) => model !== null),
	) as Settings["models"],
});

const TASK_COLUMN_NAMES = Object.keys(TASK_COLUMNS) as (keyof TaskRow)[];
/** The columns of a task that go to pages and agents; the others are the server's own. */
const SHOWN_COLUMNS = [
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
	"card",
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
		const mergeRequests = self.table(MergeRequests);
		const memoriesOf = (team: TeamId) =>
			query(Memories)
				.where((row) => eq(row.team, team))
				.orderBy((row) => row.slug);
		const tasksNewestFirst = (team: TeamId) =>
			query(Tasks)
				.where((row) => eq(row.team, team))
				.orderBy((row) => row.task, "desc");
		return {
			teams: self.queries(
				teams,
				{ map: (row) => row, reads: ["team", "project", "main", "settings"] },
				// By the table's key.
				{
					one: ({ team }: Static<typeof OfTeam>) => query(Teams).where((row) => eq(row.team, team)),
					all: (_args: Record<never, never>) => query(Teams),
				},
			),
			tasks: self.queries(
				tasks,
				{ map: (row) => row as TaskRow, reads: TASK_COLUMN_NAMES },
				{
					// Newest first: a task's id sorts by the time it was made. Each of these uses an index of the table.
					ofTeam: ({ team }) => tasksNewestFirst(team),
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
					map: (row) => Object.fromEntries(SHOWN_COLUMNS.map((column) => [column, row[column]])) as Task,
					reads: [...SHOWN_COLUMNS],
				},
				{ ofTeam: ({ team }) => tasksNewestFirst(team) },
			),
			memory: self.queries(
				memories,
				{
					map: ({ slug, kind, line, updated }) => ({ slug, kind, line, updated }),
					reads: ["slug", "kind", "line", "updated"],
				},
				// Sorted by slug, which is the order of the table's key.
				{ ofTeam: ({ team }) => memoriesOf(team) },
			),
			addTeam: ({ team, project, folder }, ctx) =>
				self.tx(async (tx) => {
					tx.put(teams, { team, project, main: NO_SESSION, settings: { ...DEFAULT_SETTINGS, folder } });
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
					const settings = withChange(row.settings, change);
					tx.update(teams, { team }, { settings });
					return settings;
				}, ctx),
			addTask: (given, ctx) =>
				self.tx(async (tx) => {
					// The same tool call can come again, after a restart or when a script is run anew.
					for await (const row of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.team, given.team)),
					))
						if (row.call === given.call) return row.task;
					const now = epochNow();
					tx.put(tasks, {
						...given,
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
						followed: 0,
						startedAt: now,
						changedAt: now,
					});
					return given.task;
				}, ctx),
			patch: ({ task, from, set, reports: newReports = [] }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { task });
					if (row === undefined || !from.includes(row.state)) return { done: 0 };
					const stateChanges = set.state !== undefined && set.state !== row.state;
					tx.update(tasks, { task }, { ...set, ...(stateChanges && { changedAt: epochNow() }) });
					for (const report of newReports) tx.put(reports, report);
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
					const current = new Map<string, Memory>();
					for await (const { team: _, ...memory } of tx.rows(memories, memoriesOf(team)))
						current.set(memory.slug, memory);
					const { memories: after, said } = applyMemoryOps(current, ops, epochNow());
					for (const slug of current.keys()) if (!after.has(slug)) tx.delete(memories, { team, slug });
					for (const [slug, memory] of after)
						if (current.get(slug) !== memory) tx.put(memories, { team, ...memory });
					return said;
				}, ctx),
			readMemories: ({ team, slugs }, ctx) =>
				self.tx(async (tx) => {
					const found: Memory[] = [];
					for await (const { team: _, ...memory } of tx.rows(memories, memoriesOf(team)))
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
					tx.put(mergeRequests, { ...row, state: "asking", request: "", url: "" });
					return null;
				}, ctx),
			patchMr: ({ mr, from, set, reports: newReports = [] }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(mergeRequests, { mr }))?.state !== from) return null;
					tx.update(mergeRequests, { mr }, set);
					for (const report of newReports) tx.put(reports, report);
					return null;
				}, ctx),
			mrs: ({ team }, ctx) =>
				self.tx(async (tx) => {
					const found: MergeRequestRow[] = [];
					for await (const row of tx.rows(
						mergeRequests,
						query(MergeRequests).where((row) => eq(row.team, team)),
					))
						found.push(row as MergeRequestRow);
					return found;
				}, ctx),
			clear: ({ team }, ctx) =>
				self.tx(async (tx) => {
					const taskIds: TaskId[] = [];
					for await (const { task } of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.team, team)),
					))
						taskIds.push(task);
					if (taskIds.length > 0) tx.deleteWhere(reviews, (row) => inArray(row.task, taskIds));
					tx.deleteWhere(tasks, (row) => eq(row.team, team));
					tx.deleteWhere(memories, (row) => eq(row.team, team));
					tx.deleteWhere(mergeRequests, (row) => eq(row.team, team));
					tx.delete(teams, { team });
					return null;
				}, ctx),
			sessionGone: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const tasksOfSession: TaskRow[] = [];
					for await (const row of tx.rows(
						tasks,
						query(Tasks).where((row) => eq(row.session, session)),
					))
						tasksOfSession.push(row as TaskRow);
					for (const { task, state } of tasksOfSession)
						tx.update(
							tasks,
							{ task },
							{
								session: NO_SESSION,
								archived: 1,
								...(!FINAL_STATES.includes(state) && {
									state: "closed",
									detail: "its session was deleted",
									changedAt: epochNow(),
								}),
							},
						);
					tx.updateWhere(teams, (row) => eq(row.main, session), { main: NO_SESSION });
					tx.deleteWhere(reports, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}

/** A new id. One made later sorts after one made earlier. */
export const newId = () => uuidv7();

/**
 * The id of a report. A job that is cut off and runs again makes the same id, so the session is told only once. `more`
 * tells apart what can happen to the same task several times.
 */
export const reportId = (what: string, task: string, more: string | number = "") => `${what}:${task}:${more}`;
