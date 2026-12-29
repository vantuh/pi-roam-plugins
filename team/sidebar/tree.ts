// Which session stands where in the sidebar of a project with a team. Only sorting: nothing is drawn or read here.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { FINAL_STATES, type Task } from "../contract.ts";

/** The sessions of a project, sorted by where they stand in the sidebar. */
export type SessionGroups<Row> = {
	readonly main: Row | undefined;
	/** The coordinators whose task isn't over. */
	readonly atWork: readonly Row[];
	/** The coordinators whose task is over. */
	readonly finished: readonly Row[];
	/** Whether every task of the finished ones landed. */
	readonly allLanded: boolean;
	readonly others: readonly Row[];
};

/**
 * Sorts a project's sessions into their groups, each in the order of `rows`. A session is a workspace in Pi Roam, so
 * `workspace` is its id. Every session that isn't known to be the team's goes to `others`.
 */
export function groupSessions<Row extends { readonly workspace: string }>(
	rows: readonly Row[],
	main: string | null,
	tasks: readonly Pick<Task, "session" | "state">[],
): SessionGroups<Row> {
	const stateBySession = new Map<string, Task["state"]>(tasks.map(({ session, state }) => [session, state]));
	const coordinators = rows.filter(({ workspace }) => workspace !== main && stateBySession.has(workspace));
	const isOver = ({ workspace }: Row) => FINAL_STATES.includes(stateBySession.get(workspace)!);
	const finished = coordinators.filter(isOver);
	return {
		main: rows.find(({ workspace }) => workspace === main),
		atWork: coordinators.filter((row) => !isOver(row)),
		finished,
		allLanded: finished.every(({ workspace }) => stateBySession.get(workspace) === "landed"),
		others: rows.filter(({ workspace }) => workspace !== main && !stateBySession.has(workspace)),
	};
}

/** What a person should look at stands before what goes on by itself. */
const MOST_URGENT_FIRST: readonly SessionStatus[] = ["failed", "unread", "working"];

/** The one status shown for many sessions: the most urgent among theirs. */
export function mostUrgent(statuses: readonly SessionStatus[]): SessionStatus {
	return MOST_URGENT_FIRST.find((status) => statuses.includes(status)) ?? "idle";
}
