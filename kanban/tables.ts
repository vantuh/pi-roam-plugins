// The store's tables: one row per task, keyed by its board and id; one row per attachment, its bytes in a file on disk
// (`files.ts`): the store stays small.

import { bool, evolveTable, int, str } from "@earendil-works/pi-roam/v1";
import { BoardId, type Column, type Task } from "./contract.ts";
import { kanbanPlugin } from "./plugin.ts";

export const TasksV1 = kanbanPlugin.table("tasks", {
	version: 1,
	// Plain text columns: the methods' schemas check every value written.
	columns: {
		board: BoardId,
		task: str(),
		title: str(),
		column: str(),
		description: str(),
		version: int(),
		madeAt: int(),
		movedAt: int(),
		session: str({ default: "" }),
	},
	key: ["board", "task"],
});
/** Version 2: a session made for a task is kept before it is told. */
export const Tasks = evolveTable(TasksV1, (t) => t.add("made", str({ default: "" })));

export const AttachmentsV1 = kanbanPlugin.table("attachments", {
	version: 1,
	columns: {
		board: BoardId,
		attachment: str(),
		task: str(),
		name: str(),
		type: str(),
		size: int(),
		received: int(),
	},
	key: ["board", "attachment"],
});
/** Version 2: agents attach files too. */
export const Attachments = evolveTable(AttachmentsV1, (t) => t.add("byAgent", bool({ default: false })));

/** A stored row as the board lists it. */
export function taskOf(
	row: Readonly<
		Record<"task" | "title" | "column" | "description" | "session", string> &
			Record<"version" | "madeAt" | "movedAt", number>
	>,
): Task {
	return {
		task: row.task,
		title: row.title,
		column: row.column as Column,
		description: row.description,
		version: row.version,
		madeAt: row.madeAt as Task["madeAt"],
		movedAt: row.movedAt as Task["movedAt"],
		session: row.session,
	};
}
