// The kanban store: one row per task, keyed by its board and id, listed per board in id order (uuidv7: oldest first).
// Server code of this plugin only: it checks no caller (the board's ticks did).

import {
	eq,
	type FacetHost,
	int,
	invalid,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import {
	BoardId,
	Column,
	DESCRIPTION_BYTES_MAX,
	Description,
	DescriptionEdits,
	Task,
	TaskId,
	Title,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { kanbanPlugin } from "./plugin.ts";

export const KanbanStore = kanbanPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		tasks: queries(Task, { ofBoard: obj({ board: BoardId }) }),
		add: method(
			obj({ board: BoardId, title: Title, column: opt(Column), description: opt(Description) }),
			obj({ task: TaskId }),
		),
		update: method(obj({ board: BoardId, task: TaskId, title: opt(Title), column: opt(Column) }), nul()),
		describe: method(
			obj({ board: BoardId, task: TaskId, markdown: Description, version: int({ min: 0 }) }),
			obj({ version: int() }),
		),
		edit: method(obj({ board: BoardId, task: TaskId, edits: DescriptionEdits }), obj({ version: int() })),
		remove: method(obj({ board: BoardId, task: TaskId }), nul()),
		/** One task of a board; `null`: none. */
		one: method(obj({ board: BoardId, task: TaskId }), union([Task, nul()])),
		/** Links a task to the session working on it and moves it to In progress. */
		link: method(obj({ board: BoardId, task: TaskId, session: str({ min: 1, max: 64 }) }), nul()),
		/** Removes every task of a board. Safe to repeat. */
		clear: method(obj({ board: BoardId }), nul()),
	},
});

const Tasks = kanbanPlugin.table("tasks", {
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

const ENCODER = new TextEncoder();

function checkSize(text: string): void {
	const bytes = ENCODER.encode(text).length;
	if (bytes <= DESCRIPTION_BYTES_MAX) return;
	throw invalid("args", `kanban: the description is ${bytes} bytes of UTF-8; at most ${DESCRIPTION_BYTES_MAX}`, {
		message: messages.message("tooLarge"),
	});
}

function gone(task: string) {
	return invalid("args", `kanban: no task ${task} on this board`, { message: messages.message("notFound") });
}

/** `text` with each edit applied in order; each `old` must occur exactly once in the text as it is then. */
export function applyEdits(text: string, edits: readonly { readonly old: string; readonly new: string }[]): string {
	let next = text;
	for (const [index, edit] of edits.entries()) {
		const at = next.indexOf(edit.old);
		if (at === -1) throw invalid("args", `kanban: edit ${index + 1}: \`old\` is not in the description`);
		if (next.indexOf(edit.old, at + 1) !== -1)
			throw invalid("args", `kanban: edit ${index + 1}: \`old\` occurs more than once; give more context`);
		next = next.slice(0, at) + edit.new + next.slice(at + edit.old.length);
	}
	return next;
}

/** A stored row as the board lists it. */
function taskOf(row: {
	readonly task: string;
	readonly title: string;
	readonly column: string;
	readonly description: string;
	readonly version: number;
	readonly madeAt: number;
	readonly movedAt: number;
	readonly session: string;
}): Task {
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

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(KanbanStore, (_params, self) => {
		const tasks = self.table(Tasks);
		return {
			tasks: self.queries(
				tasks,
				{
					map: taskOf,
					reads: ["task", "title", "column", "description", "version", "madeAt", "movedAt", "session"],
				},
				{
					ofBoard: ({ board }: { board: BoardId }) =>
						query(Tasks)
							.where((row) => eq(row.board, board))
							.orderBy((row) => row.task),
				},
			),
			add: ({ board, title, column, description }, ctx) =>
				self.tx(async (tx) => {
					checkSize(description ?? "");
					const task = uuidv7();
					const now = Date.now();
					tx.put(tasks, {
						board,
						task,
						title,
						column: column ?? "todo",
						description: description ?? "",
						version: 0,
						madeAt: now,
						movedAt: now,
						session: "",
					});
					return { task };
				}, ctx),
			update: ({ board, task, title, column }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					const moved = column !== undefined && column !== row.column;
					// An update that sets nothing is refused by the store.
					if (title === undefined && !moved) return null;
					tx.update(
						tasks,
						{ board, task },
						{
							...(title === undefined ? {} : { title }),
							...(moved ? { column, movedAt: Date.now() } : {}),
						},
					);
					return null;
				}, ctx),
			describe: ({ board, task, markdown, version }, ctx) =>
				self.tx(async (tx) => {
					checkSize(markdown);
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					if (row.version !== version)
						throw invalid("args", `kanban: the description is at version ${row.version}, not ${version}`, {
							message: messages.message("changedMeanwhile"),
						});
					if (markdown === row.description) return { version };
					tx.update(tasks, { board, task }, { description: markdown, version: version + 1 });
					return { version: version + 1 };
				}, ctx),
			edit: ({ board, task, edits }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					const markdown = applyEdits(row.description, edits);
					checkSize(markdown);
					tx.update(tasks, { board, task }, { description: markdown, version: row.version + 1 });
					return { version: row.version + 1 };
				}, ctx),
			one: ({ board, task }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					return row === undefined ? null : taskOf(row);
				}, ctx),
			link: ({ board, task, session }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					tx.update(
						tasks,
						{ board, task },
						{ session, ...(row.column === "doing" ? {} : { column: "doing", movedAt: Date.now() }) },
					);
					return null;
				}, ctx),
			remove: ({ board, task }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(tasks, { board, task });
					return null;
				}, ctx),
			clear: ({ board }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(tasks, (row) => eq(row.board, board));
					return null;
				}, ctx),
		};
	});
}
