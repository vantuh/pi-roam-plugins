// The board kind (`vantuh.kanban.board`): one per project (an `override` kind: one per place, a place below sees the
// nearest one above it), made with + New where it is wanted. Its tasks are rows of the board, not things of their own:
// the rail shows the board alone, and a session's agents reach every task through the board coming down to them
// (Participant: Write). A task is a title, a column (its status) and a Markdown description, versioned so a save never
// silently overwrites an edit made meanwhile. Data only: every facet imports it.

import {
	admin,
	arr,
	bool,
	bytes,
	EpochMs,
	editor,
	type IdOf,
	int,
	listOf,
	type MessageData,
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

/** The largest attachment, as a composer's upload: 25 MB. */
export const ATTACHMENT_BYTES_MAX = 25 * 1024 * 1024;

/** The most bytes one call carries of an attachment: a page's link closes on a message above 1 MiB. */
export const PIECE_BYTES_MAX = 512 * 1024;

/** An attachment's id on its board (a uuidv7: newer ids sort later). */
export const AttachmentId = str({ min: 1, max: 64 });

/** An attachment's file name: one name, never a path. */
export const AttachmentName = str({ min: 1, max: 255, pattern: "^[^/\\\\\\x00]+$" });

/**
 * A file attached to a task: the board's own copy, so it stays when the person's file goes. `received` is how much of
 * its `size` arrived: whole once they are equal.
 */
const ATTACHMENT_V1 = {
	attachment: AttachmentId,
	task: TaskId,
	name: str(),
	type: str(),
	size: int({ min: 0 }),
	received: int({ min: 0 }),
};
/** `byAgent`: an agent added it, not a person. */
export const Attachment = obj({ ...ATTACHMENT_V1, byAgent: bool() });
export type Attachment = Static<typeof Attachment>;

/** The board kind's one view. */
export const BoardView = kanbanPlugin.view("board");

/** What the refusal of a save over somebody else's carries: what is there now, a description's version or the title. */
export type ChangedTo = { readonly message: MessageData; readonly now: number | string };

/** The board before agents could attach files, for a page or a worker still running from then. */
const BoardKindV1 = kanbanPlugin.thing("board", {
	version: 1,
	make: { atLeast: editor },
	override: true,
	state: { tasks: listOf(Task), attachments: listOf(obj(ATTACHMENT_V1)) },
	methods: {
		/** A new task, in `column` (To do when left out). */
		add: method(obj({ title: Title, column: opt(Column), description: opt(Description) }), obj({ task: TaskId })),
		/** A task's title and/or column. */
		update: method(obj({ task: TaskId, title: opt(Title), column: opt(Column) }), nul()),
		/** A whole new description, refused when the description is no longer at `version`; answers the new version. */
		describe: method(obj({ task: TaskId, markdown: Description, version: int({ min: 0 }) }), obj({ version: int() })),
		/** Exact replacements in the description now, all or nothing; answers the new version. */
		edit: method(obj({ task: TaskId, edits: DescriptionEdits }), obj({ version: int() })),
		/** Deletes a task with its attachments. Safe to repeat. */
		remove: method(obj({ task: TaskId }), nul()),
		/** Starts attaching a file of `size` bytes to a task; its bytes follow through `append`. */
		attach: method(
			obj({
				task: TaskId,
				name: AttachmentName,
				type: str({ max: 200 }),
				size: int({ min: 0, max: ATTACHMENT_BYTES_MAX }),
			}),
			obj({ attachment: AttachmentId }),
		),
		/** The attachment's next bytes, from `offset`: what arrived before. */
		append: method(
			obj({ attachment: AttachmentId, offset: int({ min: 0 }), bytes: bytes({ min: 1, max: PIECE_BYTES_MAX }) }),
			nul(),
		),
		/** The attachment's bytes from `offset`, at most `PIECE_BYTES_MAX`; the next ones start after them. */
		piece: method(
			obj({ attachment: AttachmentId, offset: int({ min: 0 }) }),
			obj({ bytes: bytes({ max: PIECE_BYTES_MAX }) }),
		),
		/** Deletes an attachment. Safe to repeat. */
		detach: method(obj({ attachment: AttachmentId }), nul()),
		/**
		 * Takes a task into work, as the person calling: a new session where the board lives, named as the task, its first
		 * message from them naming the task; the task moves to In progress, linked to the session. Where another plugin has
		 * somebody who takes the cards (`takers.ts`), theirs gets the message and the link, and none is made. A task linked
		 * already answers its session, unless it is theirs and the task is back in To do: then they are told again.
		 */
		takeIntoWork: method(obj({ task: TaskId }), obj({ session: SessionId })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["tasks", "attachments", "piece"], atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "add", "update", "describe", "edit", "remove", "attach", "append", "detach"],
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

const BoardKindV2 = BoardKindV1.evolve((e) => e.state("attachments", listOf(Attachment)));

/**
 * A board: its tasks and their attachments, oldest first. In version 3 a new title may say which one it takes the place
 * of (`was`): it is refused when the task has another by now.
 */
export const BoardKind = BoardKindV2.evolve((e) =>
	e.args("update", obj({ task: TaskId, title: opt(Title), was: opt(Title), column: opt(Column) })),
);

/** A board's id. */
export type BoardId = IdOf<typeof BoardKind>;
export const BoardId = str<BoardId>();
