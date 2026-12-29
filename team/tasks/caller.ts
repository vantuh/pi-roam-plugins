// Which agent calls, and what it may do. The server knows the session a call comes from, whatever the agent says: Main
// is the session stored with the team, a coordinator the session of one of its tasks. These rules allow or refuse each
// change here, on the server, as an agent can overlook what its instructions say.

import { forbidden, invalid, type SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskId, TeamId } from "../contract.ts";
import type { Host, Root } from "../sessions/sessions.ts";
import type { Store } from "../store/store.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import { MAX_ROWS } from "./job.ts";

/** A call of one of the team's agents: which team and session it comes from, and what is needed to carry it out. */
export type AgentCall = {
	readonly team: TeamId;
	readonly session: SessionId;
	readonly store: Store;
	readonly host: Host;
	readonly root: Root;
};

/** The error that turns a call down. The agent reads `why`, so it says what to do instead. */
export const refusedCall = (why: string) => invalid("args", `team: ${why}`);

/** The team as it is stored; refuses a call to one that was deleted meanwhile. */
export async function teamOf({ store, team, root }: Pick<AgentCall, "store" | "team" | "root">): Promise<TeamRow> {
	const [row] = (await store.teams.one.page({ team }, 1, root)).items;
	if (row === undefined) throw refusedCall("this team is gone");
	return row;
}

/** The team, for a call that only Main may make; refuses every other caller. */
export async function requireMain(call: AgentCall): Promise<TeamRow> {
	const row = await teamOf(call);
	if (row.main !== call.session) throw forbidden("team: only Main does this");
	return row;
}

/** All tasks of the team, the newest first. */
export const tasksOf = async ({ store, team, root }: AgentCall) =>
	(await store.tasks.ofTeam.page({ team }, MAX_ROWS, root)).items;

/** The task the calling session coordinates; refuses every other caller. */
export async function requireOwnTask({ store, session, team, root }: AgentCall): Promise<TaskRow> {
	const [row] = (await store.tasks.ofSession.page({ session }, 1, root)).items;
	if (row === undefined || row.team !== team) throw forbidden("team: only a task's coordinator does this");
	return row;
}

/**
 * The task a call is about. Main has to name one of the project's tasks; a coordinator has only its own and may leave
 * `task` out.
 */
export async function requireTask(
	call: AgentCall,
	task: TaskId | undefined,
): Promise<{ row: TaskRow; byMain: boolean }> {
	const { main } = await teamOf(call);
	if (main !== call.session) {
		const row = await requireOwnTask(call);
		if (task !== undefined && task !== row.task) throw forbidden("team: a coordinator speaks for its own task alone");
		return { row, byMain: false };
	}
	const row = (await tasksOf(call)).find((each) => each.task === task);
	if (row === undefined) throw refusedCall(`there is no task ${task ?? "(name it)"}`);
	return { row, byMain: true };
}
