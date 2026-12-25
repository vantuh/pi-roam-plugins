// The tasks store: one row per task with its status and priority, keyed by the thing's id (its name and place are the
// things layer's, its description the base's text). Server code of this plugin only: it checks no caller.

import {
	eq,
	type FacetHost,
	method,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { Priority, Status, TaskId } from "./contract.ts";
import { tasksPlugin } from "./plugin.ts";

export const TaskStore = tasksPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Task `task`'s row; none before its make. */
		rows: queries(obj({ status: Status, priority: Priority }), { one: obj({ task: TaskId }) }),
		/** Sets what is given, the rest kept (`todo` and `medium` for a new row). */
		set: method(obj({ task: TaskId, status: opt(Status), priority: opt(Priority) })),
		/** Removes a task's row. Safe to repeat. */
		clear: method(obj({ task: TaskId })),
	},
});

const Rows = tasksPlugin.table("rows", {
	version: 1,
	// Plain text columns: the methods' schemas check every value written.
	columns: { task: TaskId, status: str(), priority: str() },
	key: ["task"],
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TaskStore, (_params, self) => {
		const rows = self.table(Rows);
		return {
			rows: self.queries(
				rows,
				{
					map: ({ status, priority }) => ({ status: status as Status, priority: priority as Priority }),
					reads: ["status", "priority"],
				},
				{ one: ({ task }: { task: TaskId }) => query(Rows).where((row) => eq(row.task, task)) },
			),
			set: ({ task, status, priority }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { task });
					if (row === undefined) tx.put(rows, { task, status: status ?? "todo", priority: priority ?? "medium" });
					else
						tx.update(
							rows,
							{ task },
							{ ...(status === undefined ? {} : { status }), ...(priority === undefined ? {} : { priority }) },
						);
					return null;
				}, ctx),
			clear: ({ task }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { task });
					return null;
				}, ctx),
		};
	});
}
