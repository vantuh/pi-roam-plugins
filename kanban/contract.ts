// The board kind (`vantuh.kanban.board`): one per project (an `override` kind: one per place, a place below sees the
// nearest one above it), made with + New where it is wanted. Its tasks are rows of the board, not things of their own:
// the rail shows the board alone, and a session's agents reach every task through the board coming down to them
// (Participant: Write). A task is a title, a column (its status) and a Markdown description, versioned so a save never
// silently overwrites an edit made meanwhile. Data only: every facet imports it.

import {
	admin,
	arr,
	EpochMs,
	editor,
	type IdOf,
	int,
	listOf,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { kanbanPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The columns, in the order a task moves through them. */
export const COLUMNS = ["todo", "doing", "review", "done"] as const;
export const Column = oneOf(...COLUMNS);
export type Column = Static<typeof Column>;

/** A task's id on its board (a uuidv7: newer ids sort later). */
export const TaskId = str({ min: 1, max: 64 });

/** A task's title. */
export const Title = str({ min: 1, max: 200 });

/** The largest description, in UTF-8 bytes (64 KiB): a task's notes, not a document. */
export const DESCRIPTION_BYTES_MAX = 64 * 1024;

/** A description's Markdown, empty allowed. */
export const Description = str({ max: DESCRIPTION_BYTES_MAX });

/** An exact replacement in a description now: `old` occurs in it exactly once. */
export const DescriptionEdit = obj({
	old: str({ min: 1, max: DESCRIPTION_BYTES_MAX }),
	new: str({ max: DESCRIPTION_BYTES_MAX }),
});

/** The replacements of one edit, applied in order. */
export const DescriptionEdits = arr(DescriptionEdit, { min: 1, max: 100 });

/**
 * A task as the board lists it: its column, its description and that description's version (one up per change), when
 * it was made and last moved, and the session working on it (`""`: none).
 */
export const Task = obj({
	task: TaskId,
	title: str(),
	column: Column,
	description: str(),
	version: int({ min: 0 }),
	madeAt: EpochMs,
	movedAt: EpochMs,
	session: str(),
});
export type Task = Static<typeof Task>;

/** The board kind's one view. */
export const BoardView = kanbanPlugin.view("board");

/** A board: its tasks, oldest first. */
export const BoardKind = kanbanPlugin.thing("board", {
	version: 1,
	make: { atLeast: editor },
	override: true,
	state: { tasks: listOf(Task) },
	methods: {
		/** A new task, in `column` (To do when left out). */
		add: method(obj({ title: Title, column: opt(Column), description: opt(Description) }), obj({ task: TaskId })),
		/** A task's title and/or column. */
		update: method(obj({ task: TaskId, title: opt(Title), column: opt(Column) }), nul()),
		/** A whole new description, refused when the description is no longer at `version`; answers the new version. */
		describe: method(obj({ task: TaskId, markdown: Description, version: int({ min: 0 }) }), obj({ version: int() })),
		/** Exact replacements in the description now, all or nothing; answers the new version. */
		edit: method(obj({ task: TaskId, edits: DescriptionEdits }), obj({ version: int() })),
		/** Deletes a task. Safe to repeat. */
		remove: method(obj({ task: TaskId }), nul()),
		/**
		 * Takes a task into work, as the person calling: a new session where the board lives, named as the task, its first
		 * message from them naming the task; the task moves to In progress, linked to the session. A task linked already
		 * answers its session, making none.
		 */
		takeIntoWork: method(obj({ task: TaskId }), obj({ session: SessionId })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["tasks"], atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "add", "update", "describe", "edit", "remove"],
			atLeast: participant,
		},
		// People only (agents at Admin): a session's agents never start sessions from the board.
		dispatch: {
			label: messages.message("tickDispatch"),
			gives: ["read", "takeIntoWork"],
			atLeast: { people: participant, agents: admin },
		},
	},
	input: obj({}),
});

/** A board's id. */
export type BoardId = IdOf<typeof BoardKind>;
export const BoardId = str<BoardId>();
