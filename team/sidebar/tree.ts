// Who stands where in the sidebar of a project with a team, and what a fold says of what it hides. Pure.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { OVER, type Task } from "../contract.ts";

export type Tree<Row> = {
	readonly main: Row | undefined;
	/** The coordinators at work. */
	readonly open: readonly Row[];
	/** The coordinators whose task is over, and whether all of those landed. */
	readonly finished: readonly Row[];
	readonly landed: boolean;
	readonly others: readonly Row[];
};

/** Each group in the order of `rows`; every session that isn't surely one of the team's is an other. */
export function treeOf<Row extends { readonly workspace: string }>(
	rows: readonly Row[],
	main: string | null,
	tasks: readonly Pick<Task, "session" | "state">[],
): Tree<Row> {
	const states = new Map<string, Task["state"]>(tasks.map(({ session, state }) => [session, state]));
	const coordinators = rows.filter(({ workspace }) => workspace !== main && states.has(workspace));
	const isOver = ({ workspace }: Row) => OVER.includes(states.get(workspace)!);
	const finished = coordinators.filter(isOver);
	return {
		main: rows.find(({ workspace }) => workspace === main),
		open: coordinators.filter((row) => !isOver(row)),
		finished,
		landed: finished.every(({ workspace }) => states.get(workspace) === "landed"),
		others: rows.filter(({ workspace }) => workspace !== main && !states.has(workspace)),
	};
}

const LOUDEST: readonly SessionStatus[] = ["failed", "unread", "working"];

/** The one status standing for all of `statuses`: what asks for a look before what goes on by itself. */
export function loudest(statuses: readonly SessionStatus[]): SessionStatus {
	return LOUDEST.find((status) => statuses.includes(status)) ?? "idle";
}
