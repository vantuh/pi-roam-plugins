// Which session stands where in the sidebar of a project with a team. Only sorting: nothing is drawn or read here.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { FINAL_STATES, type Task } from "../contract.ts";

/** The two ways a task can end without landing. */
export type NotLanded = Extract<Task["state"], "closed" | "failed">;

/** The sessions of a project, sorted by where they stand in the sidebar. */
export type SessionGroups<Row> = {
	readonly main: Row | undefined;
	/** The coordinators whose task isn't over. */
	readonly atWork: readonly Row[];
	/** The coordinators whose task is over. */
	readonly finished: readonly Row[];
	/** How the finished tasks ended that didn't land, by their session. */
	readonly notLanded: ReadonlyMap<string, NotLanded>;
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
	return {
		main: rows.find(({ workspace }) => workspace === main),
		atWork: coordinators.filter((row) => !isOver(row)),
		finished: coordinators.filter(isOver),
		notLanded: new Map(
			tasks.flatMap(({ session, state }) =>
				state === "closed" || state === "failed" ? [[session, state] as const] : [],
			),
		),
		others: rows.filter(({ workspace }) => workspace !== main && !stateBySession.has(workspace)),
	};
}

/** What a person should look at stands before what goes on by itself. */
const MOST_URGENT_FIRST: readonly SessionStatus[] = ["failed", "unread", "working"];

/** The one status shown for many sessions: the most urgent among theirs. */
export function mostUrgent(statuses: readonly SessionStatus[]): SessionStatus {
	return MOST_URGENT_FIRST.find((status) => statuses.includes(status)) ?? "idle";
}
