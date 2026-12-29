// The store's tables and the shapes of their rows: teams, tasks, reviews, memories, messages not yet delivered (`Reports`)
// and merge requests. What reads and writes them is `store.ts`.

import {
	arr,
	EpochMs,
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
import { Finding, type MemoryKind, Settings, TaskId, TaskState, TeamId } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";

export const NO_SESSION = "" as SessionId;

export const TeamRow = obj({ team: TeamId, project: WorkspaceId, main: SessionId, settings: Settings });
export type TeamRow = Static<typeof TeamRow>;

export const TASK = {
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

export const TaskPatch = obj({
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
export const Report = obj({ id: str(), session: SessionId, text: str() });
export type Report = Static<typeof Report>;

const REVIEW = { task: TaskId, at: int(), commit: str(), code: str(), findings: arr(Finding) };
export const Review = obj(REVIEW);
export type Review = Static<typeof Review>;

export const MR = {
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

export const Teams = teamPlugin.table("teams", {
	version: 1,
	columns: { team: TeamId, project: WorkspaceId, main: SessionId, settings: json(Settings, { version: 1 }) },
	key: ["team"],
	indexes: { by_main: ["main", "team"] },
});
export const Tasks = teamPlugin.table("tasks", {
	version: 1,
	columns: { ...TASK, state: str<TaskState>() },
	key: ["task"],
	indexes: { by_team: ["team", "task"], by_session: ["session", "task"] },
});
export const Reviews = teamPlugin.table("reviews", {
	version: 1,
	columns: { ...REVIEW, findings: json(arr(Finding), { version: 1 }) },
	key: ["task", "at"],
});
export const Memories = teamPlugin.table("memories", {
	version: 1,
	columns: { team: TeamId, slug: str(), kind: str<MemoryKind>(), line: str(), body: str(), updated: EpochMs },
	key: ["team", "slug"],
});
export const Reports = teamPlugin.table("reports", {
	version: 1,
	columns: { id: str(), session: SessionId, text: str() },
	key: ["id"],
});
export const Mrs = teamPlugin.table("mrs", {
	version: 1,
	columns: { ...MR, state: str<MrRow["state"]>() },
	key: ["mr"],
	indexes: { by_team: ["team", "mr"] },
});
