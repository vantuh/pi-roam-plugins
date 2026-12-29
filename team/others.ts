// Which of a project's sessions are its team's, and what the sidebar's group of the others says while it is folded. Pure.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Task } from "./contract.ts";

/** Main first, then its coordinators in the order of `rows`; every session that isn't surely one of them is an other. */
export function splitByTeam<Row extends { readonly workspace: string }>(
	rows: readonly Row[],
	main: string | null,
	tasks: readonly Pick<Task, "session">[],
): { readonly team: readonly Row[]; readonly others: readonly Row[] } {
	const coordinators = new Set(tasks.map(({ session }) => session));
	const team: Row[] = [];
	const others: Row[] = [];
	for (const row of rows) {
		if (row.workspace === main) team.unshift(row);
		else (coordinators.has(row.workspace) ? team : others).push(row);
	}
	return { team, others };
}

const LOUDEST: readonly SessionStatus[] = ["failed", "unread", "working"];

/** The one status standing for all of `statuses`: what asks for a look before what goes on by itself. */
export function loudest(statuses: readonly SessionStatus[]): SessionStatus {
	return LOUDEST.find((status) => statuses.includes(status)) ?? "idle";
}
