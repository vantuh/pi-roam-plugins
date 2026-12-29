// The kanban store: one row per task, keyed by its board and id, listed per board in id order (uuidv7: oldest first);
// one row per attachment, its bytes in a file on disk (`files.ts`): the store stays small.
// Server code of this plugin only: it checks no caller (the board's ticks did).

import {
	and,
	bool,
	bytes,
	type Context,
	eq,
	evolveTable,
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
	reportError,
	str,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import {
	ATTACHMENT_BYTES_MAX,
	Attachment,
	AttachmentId,
	AttachmentName,
	BoardId,
	type ChangedTo,
	Column,
	DESCRIPTION_BYTES_MAX,
	Description,
	DescriptionEdits,
	PIECE_BYTES_MAX,
	Task,
	TaskId,
	Title,
} from "./contract.ts";
import { AttachmentFiles } from "./files.ts";
import { messages } from "./messages.ts";
import { typeOf } from "./picture.ts";
import { kanbanPlugin } from "./plugin.ts";
import { CardMove } from "./takers.ts";

export const KanbanStore = kanbanPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		tasks: queries(Task, { ofBoard: obj({ board: BoardId }) }),
		add: method(
			obj({ board: BoardId, title: Title, column: opt(Column), description: opt(Description) }),
			obj({ task: TaskId }),
		),
		update: method(
			obj({ board: BoardId, task: TaskId, title: opt(Title), was: opt(Title), column: opt(Column) }),
			nul(),
		),
		describe: method(
			obj({ board: BoardId, task: TaskId, markdown: Description, version: int({ min: 0 }) }),
			obj({ version: int() }),
		),
		edit: method(obj({ board: BoardId, task: TaskId, edits: DescriptionEdits }), obj({ version: int() })),
		remove: method(obj({ board: BoardId, task: TaskId }), nul()),
		/** One task of a board; `null`: none. */
		one: method(obj({ board: BoardId, task: TaskId }), union([Task, nul()])),
		/** The session made for a task and not told of it yet; `""`: none. */
		made: method(obj({ board: BoardId, task: TaskId }), str()),
		/** Keeps the session just made for a task, until `link`. */
		keep: method(obj({ board: BoardId, task: TaskId, session: str({ min: 1, max: 64 }) }), nul()),
		/**
		 * Links a task to the session working on it and moves it to In progress; with `movedAt` only if it wasn't moved
		 * since then.
		 */
		link: method(
			obj({ board: BoardId, task: TaskId, session: str({ min: 1, max: 64 }), movedAt: opt(int()) }),
			nul(),
		),
		/** Takes the link to a session that is gone from every task. Safe to repeat. */
		unlink: method(obj({ session: str({ min: 1, max: 64 }) }), nul()),
		/** Moves a task as the work for it goes. Leaves one alone that was moved since, or is gone. Safe to repeat. */
		follow: method(CardMove, nul()),
		attachments: queries(Attachment, { ofBoard: obj({ board: BoardId }) }),
		attach: method(
			obj({
				board: BoardId,
				task: TaskId,
				name: AttachmentName,
				type: str({ max: 200 }),
				size: int({ min: 0, max: ATTACHMENT_BYTES_MAX }),
				byAgent: bool(),
			}),
			obj({ attachment: AttachmentId }),
		),
		append: method(
			obj({
				board: BoardId,
				attachment: AttachmentId,
				offset: int({ min: 0 }),
				bytes: bytes({ min: 1, max: PIECE_BYTES_MAX }),
			}),
			nul(),
		),
		piece: method(
			obj({ board: BoardId, attachment: AttachmentId, offset: int({ min: 0 }) }),
			obj({ bytes: bytes({ max: PIECE_BYTES_MAX }) }),
		),
		detach: method(obj({ board: BoardId, attachment: AttachmentId }), nul()),
		/** Removes every task of a board, attachments with them. Safe to repeat. */
		clear: method(obj({ board: BoardId }), nul()),
	},
});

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
const Tasks = evolveTable(TasksV1, (t) => t.add("made", str({ default: "" })));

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
const Attachments = evolveTable(AttachmentsV1, (t) => t.add("byAgent", bool({ default: false })));

/** How long an upload may take: one still not whole after it was cut short (its page closed). */
const UPLOAD_MS_MAX = 24 * 60 * 60 * 1000;

/** When a uuidv7 was made: its first 48 bits. */
function madeAtOf(id: string): number {
	return Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16);
}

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

/** Refuses a save over somebody else's: with what is there `now`, for the next one to begin from (`ChangedTo`). */
function changed(what: string, message: ChangedTo["message"], now: ChangedTo["now"]) {
	return invalid("args", `kanban: ${what}`, { message, now } satisfies ChangedTo);
}

function attachmentGone(attachment: string) {
	return invalid("args", `kanban: no attachment ${attachment} on this board`, {
		message: messages.message("attachmentGone"),
	});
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
		const attachments = self.table(Attachments);
		const runtime = self.registry(ServerRuntime);
		const files = () => new AttachmentFiles(runtime.value.dataDir);
		const ofBoard = ({ board }: { board: BoardId }) =>
			query(Attachments)
				.where((row) => eq(row.board, board))
				.orderBy((row) => row.attachment);
		/** Removes `board`'s files left without a row. The rows are what counts: a failure is reported, tried next time. */
		const sweep = async (board: BoardId, ctx: Context): Promise<null> => {
			const kept = () =>
				self.tx(async (tx) => {
					const ids = new Set<string>();
					for await (const { attachment } of tx.rows(attachments, ofBoard({ board }))) ids.add(attachment);
					return ids;
				}, ctx);
			await files()
				.sweep(board, kept)
				.catch((error: unknown) => reportError(`kanban: files of board ${board} not removed`, error, ctx));
			return null;
		};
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
			update: ({ board, task, title, was, column }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					if (title !== undefined && was !== undefined && row.title !== was && row.title !== title)
						throw changed(
							`the title is ${JSON.stringify(row.title)} by now`,
							messages.message("titleChanged", row.title),
							row.title,
						);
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
						throw changed(
							`the description is at version ${row.version}, not ${version}`,
							messages.message("changedMeanwhile"),
							row.version,
						);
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
			made: ({ board, task }, ctx) => self.tx(async (tx) => (await tx.get(tasks, { board, task }))?.made ?? "", ctx),
			keep: ({ board, task, session }, ctx) =>
				self.tx(async (tx) => {
					tx.update(tasks, { board, task }, { made: session });
					return null;
				}, ctx),
			link: ({ board, task, session, movedAt }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined) throw gone(task);
					const moves = row.column !== "doing" && (movedAt === undefined || movedAt === row.movedAt);
					tx.update(
						tasks,
						{ board, task },
						{ session, made: "", ...(moves ? { column: "doing", movedAt: Date.now() } : {}) },
					);
					return null;
				}, ctx),
			follow: ({ board, task, from, to, at, session = "" }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(tasks, { board, task });
					if (row === undefined || row.movedAt > at || !from.includes(row.column as Column)) return null;
					// Moved when it happened, not now: whatever a person did since then stays later than this.
					tx.update(tasks, { board, task }, { column: to, movedAt: at, session: row.session || session });
					return null;
				}, ctx),
			unlink: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.updateWhere(tasks, (row) => eq(row.session, session), { session: "" });
					tx.updateWhere(tasks, (row) => eq(row.made, session), { made: "" });
					return null;
				}, ctx),
			attachments: self.queries(
				attachments,
				{
					map: ({ attachment, task, name, type, size, received, byAgent }) => ({
						attachment,
						task,
						name,
						type,
						size,
						received,
						byAgent,
					}),
					reads: ["attachment", "task", "name", "type", "size", "received", "byAgent"],
				},
				{ ofBoard },
			),
			attach: async ({ board, task, name, type, size, byAgent }, ctx) => {
				const attachment = uuidv7();
				await self.tx(async (tx) => {
					if ((await tx.get(tasks, { board, task })) === undefined) throw gone(task);
					for await (const old of tx.rows(attachments, ofBoard({ board })))
						if (old.received < old.size && madeAtOf(old.attachment) < Date.now() - UPLOAD_MS_MAX)
							tx.delete(attachments, { board, attachment: old.attachment });
					tx.put(attachments, { board, attachment, task, name, type, size, received: 0, byAgent });
				}, ctx);
				await sweep(board, ctx);
				return { attachment };
			},
			append: ({ board, attachment, offset, bytes }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(attachments, { board, attachment });
					if (row === undefined) throw attachmentGone(attachment);
					const received = offset + bytes.length;
					if (offset !== row.received || received > row.size)
						throw invalid("args", `kanban: ${bytes.length} bytes at ${offset} of ${row.received}/${row.size}`);
					await files().write(board, attachment, offset, bytes);
					const type = offset === 0 ? typeOf(bytes, row.type) : row.type;
					tx.update(attachments, { board, attachment }, { received, type });
					return null;
				}, ctx),
			piece: async ({ board, attachment, offset }, ctx) => {
				// The row first: a caller's `attachment` names a file only once it is one of this board's.
				const row = await self.tx(async (tx) => tx.get(attachments, { board, attachment }), ctx);
				const bytes = row === undefined ? undefined : await files().read(board, attachment, offset);
				if (bytes === undefined) throw attachmentGone(attachment);
				return { bytes };
			},
			detach: async ({ board, attachment }, ctx) => {
				await self.tx(async (tx) => tx.delete(attachments, { board, attachment }), ctx);
				return sweep(board, ctx);
			},
			remove: async ({ board, task }, ctx) => {
				await self.tx(async (tx) => {
					tx.delete(tasks, { board, task });
					tx.deleteWhere(attachments, (row) => and(eq(row.board, board), eq(row.task, task)));
				}, ctx);
				return sweep(board, ctx);
			},
			clear: async ({ board }, ctx) => {
				await self.tx(async (tx) => {
					tx.deleteWhere(tasks, (row) => eq(row.board, board));
					tx.deleteWhere(attachments, (row) => eq(row.board, board));
				}, ctx);
				return sweep(board, ctx);
			},
		};
	});
}
