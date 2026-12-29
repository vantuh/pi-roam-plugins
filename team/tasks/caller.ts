// Which agent asks something of the server, and what it may. Who asks comes from the link: Main is the session the team
// keeps, a coordinator the session of one of its tasks. What an agent changes is allowed or refused by these rules, on the
// server and not in a prompt.

import { forbidden, invalid, type SessionId } from "@earendil-works/pi-roam/v1";
import type { TaskId, TeamId } from "../contract.ts";
import type { Host, Root } from "../sessions/sessions.ts";
import type { Store } from "../store/store.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";

/** Who calls, and what with. */
export type Call = {
	readonly team: TeamId;
	readonly session: SessionId;
	readonly store: Store;
	readonly host: Host;
	readonly root: Root;
};

export const refused = (why: string) => invalid("args", `team: ${why}`);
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

export const tasksOf = async ({ store, team, root }: Call) =>
	(await store.tasks.ofTeam.page({ team }, MANY, root)).items;

/** The task `session` coordinates. */
export async function ownTask({ store, session, team, root }: Call): Promise<TaskRow> {
	const [row] = (await store.tasks.ofSession.page({ session }, 1, root)).items;
	if (row === undefined || row.team !== team) throw forbidden("team: only a task's coordinator does this");
	return row;
}

/** Task `task` for Main, or the caller's own. */
export async function named(call: Call, task: TaskId | undefined): Promise<{ row: TaskRow; byMain: boolean }> {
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
