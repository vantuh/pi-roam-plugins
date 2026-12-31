// What is stored, table by table and column by column: teams, tasks, reviews, messages not yet delivered (`Reports`),
// merge requests, and the notes of the time before `../../memory`. Everything that reads or writes them is in `store.ts`.
// The names of tables and columns are in the data on people's machines: they can't be changed as names in the code can.

import {
	arr,
	EpochMs,
	evolveTable,
	int,
	json,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { NoteKind } from "../../memory/contract.ts";
import { Finding, Settings, TaskId, TaskState, TeamId } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";

/** Stands in a column where there is no session, or none yet. */
export const NO_SESSION = "" as SessionId;

export const TeamRow = obj({ team: TeamId, project: WorkspaceId, main: SessionId, settings: Settings });
export type TeamRow = Static<typeof TeamRow>;

/** A task's columns in the first version of its table. What people see of them has its comments at `Task` in `../contract.ts`. */
const TASK_COLUMNS_V1 = {
	task: TaskId,
	team: TeamId,
	project: WorkspaceId,
	title: str(),
	prompt: str(),
	/** Main's tool call that started it. When the same call comes again, no second task is made. */
	call: str(),
	state: TaskState,
	session: SessionId,
	/** The repository it works in, and the branch it lands on. It keeps both, also when the settings change. */
	folder: str(),
	target: str(),
	/** The branch its feature starts from; empty where all tasks land on one branch. */
	base: str(),
	gitBranch: str(),
	worktree: str(),
	/** 1 once its worktree is there and set up. */
	prepared: int(),
	detail: str(),
	stopped: str(),
	/**
	 * What its coordinator submitted: the commit, the message for the commit on the target, the words for the person,
	 * and a note for Main alone.
	 */
	commit: str(),
	message: str(),
	summary: str(),
	note: str(),
	/** The commit the lander made of it, and the target's commit it was made on and checked with. */
	merged: str(),
	mergedOn: str(),
	/** The question to a person that is open now, and how many have been asked for this task. */
	request: str(),
	asked: int(),
	landed: str(),
	waitsFor: str(),
	/** 1 once it is tidied up: its worktree is removed, or kept for good because it holds work. */
	cleaned: int(),
	/** 1 once its session is archived, or was deleted. */
	archived: int(),
	startedAt: EpochMs,
	changedAt: EpochMs,
};
/** A task's row. */
export const TASK_COLUMNS = {
	...TASK_COLUMNS_V1,
	/** The card of the project's kanban board it is for, and that board; both empty when it is for none. */
	board: str(),
	card: str(),
	/** How far its card has followed it: 1 once it was moved for the task's start, 2 once for its end. */
	followed: int(),
};
export const TaskRow = obj(TASK_COLUMNS);
export type TaskRow = Static<typeof TaskRow>;

/** What a write may change of a task; what is left out stays. */
export const TaskPatch = obj({
	state: opt(TASK_COLUMNS.state),
	session: opt(TASK_COLUMNS.session),
	target: opt(TASK_COLUMNS.target),
	prepared: opt(TASK_COLUMNS.prepared),
	detail: opt(TASK_COLUMNS.detail),
	stopped: opt(TASK_COLUMNS.stopped),
	commit: opt(TASK_COLUMNS.commit),
	message: opt(TASK_COLUMNS.message),
	summary: opt(TASK_COLUMNS.summary),
	note: opt(TASK_COLUMNS.note),
	merged: opt(TASK_COLUMNS.merged),
	mergedOn: opt(TASK_COLUMNS.mergedOn),
	request: opt(TASK_COLUMNS.request),
	asked: opt(TASK_COLUMNS.asked),
	landed: opt(TASK_COLUMNS.landed),
	waitsFor: opt(TASK_COLUMNS.waitsFor),
	cleaned: opt(TASK_COLUMNS.cleaned),
	archived: opt(TASK_COLUMNS.archived),
	followed: opt(TASK_COLUMNS.followed),
});
export type TaskPatch = Static<typeof TaskPatch>;

/**
 * A report: a message from the plugin to a session, which wakes its agent. It is stored in the same write as what it
 * tells of, and deleted once it is sent (`deliver` in `../tasks/engine.ts`).
 */
export const Report = obj({ id: str(), session: SessionId, text: str() });
export type Report = Static<typeof Report>;

/**
 * A review: what a reviewer found in the code up to `commit`. `code` is that code's fingerprint (`fingerprintOf` in
 * `../landing/git.ts`).
 */
const REVIEW_COLUMNS = { task: TaskId, at: int(), commit: str(), code: str(), findings: arr(Finding) };
export const Review = obj(REVIEW_COLUMNS);
export type Review = Static<typeof Review>;

/**
 * A feature's merge request. `asking`: a person is asked. `making`: they said yes, and it is pushed and opened. `made`,
 * `failed`, `refused`: how it ended.
 */
export const MERGE_REQUEST_COLUMNS = {
	mr: str(),
	team: TeamId,
	branch: str(),
	base: str(),
	title: str(),
	description: str(),
	state: oneOf("asking", "making", "made", "failed", "refused"),
	request: str(),
	url: str(),
	/**
	 * The repository, its remote, and the commit the person is asked about: only that is pushed, whatever lands on the
	 * branch meanwhile.
	 */
	folder: str(),
	remote: str(),
	commit: str(),
};
export const MergeRequestRow = obj(MERGE_REQUEST_COLUMNS);
export type MergeRequestRow = Static<typeof MergeRequestRow>;

export const Teams = teamPlugin.table("teams", {
	version: 1,
	columns: { team: TeamId, project: WorkspaceId, main: SessionId, settings: json(Settings, { version: 1 }) },
	key: ["team"],
	indexes: { by_main: ["main", "team"] },
});
export const TasksV1 = teamPlugin.table("tasks", {
	version: 1,
	columns: { ...TASK_COLUMNS_V1, state: str<TaskState>() },
	key: ["task"],
	indexes: { by_team: ["team", "task"], by_session: ["session", "task"] },
});
/** Version 2: a task can be for a card. Those from before are for none. */
export const Tasks = evolveTable(TasksV1, (t) =>
	t
		.add("board", str({ default: "" }))
		.add("card", str({ default: "" }))
		.add("followed", int({ default: 0 })),
);
export const Reviews = teamPlugin.table("reviews", {
	version: 1,
	columns: { ...REVIEW_COLUMNS, findings: json(arr(Finding), { version: 1 }) },
	key: ["task", "at"],
});
/**
 * The project's notes from before the memory was a plugin of its own. Nothing writes them any more. They stay for the
 * version before, should somebody go back to it, and `MovedNotes` says how far they have been handed over.
 */
export const OldNotes = teamPlugin.table("memories", {
	version: 1,
	columns: { team: TeamId, slug: str(), kind: str<NoteKind>(), line: str(), body: str(), updated: EpochMs },
	key: ["team", "slug"],
});
/** A team has a row once its project has a memory. That has the old notes up to the time `upTo`. */
export const MovedNotes = teamPlugin.table("moved-notes", {
	version: 1,
	columns: { team: TeamId, upTo: EpochMs },
	key: ["team"],
});
export const Reports = teamPlugin.table("reports", {
	version: 1,
	columns: { id: str(), session: SessionId, text: str() },
	key: ["id"],
});
export const MergeRequests = teamPlugin.table("mrs", {
	version: 1,
	columns: { ...MERGE_REQUEST_COLUMNS, state: str<MergeRequestRow["state"]>() },
	key: ["mr"],
	indexes: { by_team: ["team", "mr"] },
});
