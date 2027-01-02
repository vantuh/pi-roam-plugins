// The agents' tools for a board's tasks and their files, and what the agents are told of them.

import {
	agentTool,
	arr,
	type Context,
	type Ctx,
	described,
	int,
	type ListOf,
	obj,
	opt,
	type PiRoamPrincipal,
	str,
	type Watchable,
	type WithTicks,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { chord, type ExecutionEnv, type ImageProcessor } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	type Attachment,
	AttachmentId,
	AttachmentName,
	BoardId,
	BoardKind,
	Column,
	Description,
	DescriptionEdits,
	type Task,
	TaskId,
	Title,
} from "../contract.ts";
import { attachFile, bytesOf } from "../transfer.ts";
import { localFile, shrunkBy } from "./local-file.ts";
import { saveCopy } from "./saved-copy.ts";

const BOARD_FROM = "`board` from the kanban section of your prompt";
const TASK_FROM = `\`task\` from the kanban section or ${agentTool(BoardKind.name, "list")}`;

export const DESCRIPTION =
	"Kanban boards: a project's tasks in columns todo, doing, review, done, each with a Markdown description.";

export const INSTRUCTIONS = [
	"A board belongs to a project and every session in it sees it. A task's column is its status: `todo` not started, " +
		"`doing` being worked on, `review` finished and waiting for a person to look, `done` accepted.",
	"When you start on a task move it to `doing`; when you finish, to `review` (a person moves it to `done`). Leave the " +
		"column alone where you are told that it moves by itself. Keep what you learn in its description with edit (exact " +
		"replacements) so the next session finds it.",
	"A task's attachments (pictures, files) are part of what it asks: read lists them, attachment gives each as a file " +
		"on your machine; look at it with `tools.read({ path })` before you start. attach puts a file of yours there: people " +
		"see pictures on the task, so show with one what you changed on a screen.",
	"People edit descriptions too: read a task right before writing its whole description.",
].join("\n");

/** What the tools for files need; both come later than the tools are made, so they are read at the call. */
export type Machine = {
	/** The session's folder in the uploads folder of the machine `env` works on, where a composer's uploads land. */
	folder?: (env: ExecutionEnv, context: Context) => Promise<string>;
	images?: ImageProcessor;
};

export const boardTools = (machine: Machine) => [
	list(),
	read(),
	attachment(machine),
	attach(machine),
	add(),
	update(),
	edit(),
	write(),
	remove(),
];

/** An attachment as `read` lists it. */
const Attached = obj({ attachment: AttachmentId, name: str(), type: str(), size: int() });

const Listed = obj({ task: TaskId, title: str(), column: Column, session: str() });

function list() {
	return defineTool({
		name: "list",
		description: `Lists a board's tasks (${BOARD_FROM}), oldest first, without descriptions. Answers \`{ tasks }\`.`,
		parameters: obj({ board: BoardId }),
		structuredOutputSchema: obj({ tasks: arr(Listed) }),
		replay: "safe",
		execute: async ({ board }, _api, context) =>
			answered(
				await onBoard(board, "read", context, async (ref, ctx) => {
					const rows = await rowsOf(ref.tasks, ctx);
					return { tasks: rows.map(({ task, title, column, session }) => ({ task, title, column, session })) };
				}),
			),
	});
}

function read() {
	return defineTool({
		name: "read",
		description: `Reads a task (${TASK_FROM}) of a board (${BOARD_FROM}): its title, column, description, the description's version and its attachments (${agentTool(BoardKind.name, "attachment")} gives one's content). Answers \`{ title, column, markdown, version, attachments }\`.`,
		parameters: obj({ board: BoardId, task: TaskId }),
		structuredOutputSchema: obj({
			title: str(),
			column: Column,
			markdown: str(),
			version: int(),
			attachments: arr(Attached),
		}),
		replay: "safe",
		execute: async ({ board, task }, _api, context) =>
			answered(
				await onBoard(board, "read", context, async (ref, ctx) => {
					const found = (await rowsOf(ref.tasks, ctx)).find((row) => row.task === task);
					if (found === undefined) throw new Error(`kanban: no task ${task} on board ${board}`);
					const attachments = (await rowsOf(ref.attachments, ctx))
						.filter((row) => row.task === task && row.received === row.size)
						.map(({ attachment, name, type, size }) => ({ attachment, name, type, size }));
					const { title, column, description: markdown, version } = found;
					return { title, column, markdown, version, attachments };
				}),
			),
	});
}

function attachment(machine: Machine) {
	return defineTool({
		name: "attachment",
		description:
			`Writes a copy of a task's attachment (\`attachment\` from ${agentTool(BoardKind.name, "read")}; ${BOARD_FROM}) to ` +
			"your machine. Answers `{ path }`: its full path, for `tools.read()` (a picture is shown fitted to your limits) " +
			"or a command.",
		parameters: obj({ board: BoardId, attachment: AttachmentId }),
		structuredOutputSchema: obj({ path: str() }),
		replay: "safe",
		execute: async ({ board, attachment }, { env }, context) => {
			const { folder } = machine;
			if (env === undefined || folder === undefined)
				throw new Error("kanban: an attachment needs a machine to be written to; none here");
			const { file, bytes } = await onBoard(board, "read", context, async (ref, ctx) => {
				const file = (await rowsOf(ref.attachments, ctx)).find((row) => row.attachment === attachment);
				if (file === undefined) throw new Error(`kanban: no attachment ${attachment} on board ${board}`);
				if (file.received < file.size) throw new Error(`kanban: ${file.name} is still being uploaded`);
				return { file, bytes: await bytesOf(ref, file, ctx) };
			});
			return answered({ path: await saveCopy(env, await folder(env, context), file, bytes, context) });
		},
	});
}

function attach(machine: Machine) {
	return defineTool({
		name: "attach",
		description:
			`Attaches a copy of a file on your machine to a task (${TASK_FROM}; ${BOARD_FROM}): a picture, before and after, or a ` +
			"report. People see pictures on the task itself. One file of at most 25 MB, no folder and no symbolic link; a PNG, " +
			"JPEG or WebP with a side over 2000 px is drawn smaller where that saves room, a WebP then becoming a PNG. " +
			"Answers what is there now, `{ attachment, name, type, size }`; on an error nothing is.",
		parameters: obj({
			board: BoardId,
			task: TaskId,
			path: described(str({ min: 1, max: 4_096 }), "The file on your machine; relative: to your working folder"),
			name: opt(described(AttachmentName, "What people call it, with its extension; left out: the file's own name")),
		}),
		structuredOutputSchema: Attached,
		execute: async ({ board, task, path, name }, { env }, context) => {
			const { images } = machine;
			if (env === undefined || images === undefined)
				throw new Error("kanban: a file to attach needs a machine to be read from; none here");
			const file = await shrunkBy(images, await localFile(env, path, name, context));
			const attachment = await onBoard(board, "write", context, (ref, ctx) => attachFile(ref, task, file, ctx));
			return answered({ attachment, name: file.name, type: file.type, size: file.size });
		},
	});
}

function add() {
	return defineTool({
		name: "add",
		description: `Adds a task titled \`title\` to a board (${BOARD_FROM}), in \`column\` (todo when left out), with a Markdown \`description\`. Answers \`{ task }\`.`,
		parameters: obj({ board: BoardId, title: Title, column: opt(Column), description: opt(Description) }),
		structuredOutputSchema: obj({ task: TaskId }),
		execute: async ({ board, ...args }, _api, context) =>
			answered(await onBoard(board, "write", context, (ref, ctx) => ref.add(args, ctx))),
	});
}

function update() {
	return defineTool({
		name: "update",
		description: `Sets a task's \`title\` and/or \`column\` (${TASK_FROM}; ${BOARD_FROM}). Answers \`{}\`.`,
		parameters: obj({ board: BoardId, task: TaskId, title: opt(Title), column: opt(Column) }),
		structuredOutputSchema: obj({}),
		execute: async ({ board, ...args }, _api, context) => {
			await onBoard(board, "write", context, (ref, ctx) => ref.update(args, ctx));
			return answered({});
		},
	});
}

function edit() {
	return defineTool({
		name: "edit",
		description:
			`Applies \`edits\` to a task's description (${TASK_FROM}; ${BOARD_FROM}) as it is now, in order: each \`old\` ` +
			"must occur exactly once, or nothing changes. Answers `{ version }`.",
		parameters: obj({ board: BoardId, task: TaskId, edits: DescriptionEdits }),
		structuredOutputSchema: obj({ version: int() }),
		execute: async ({ board, ...args }, _api, context) =>
			answered(await onBoard(board, "write", context, (ref, ctx) => ref.edit(args, ctx))),
	});
}

function write() {
	return defineTool({
		name: "write",
		description:
			`Replaces a task's whole description (${TASK_FROM}; ${BOARD_FROM}) with \`markdown\`, refused when it changed ` +
			"since `version` (read's). For a few changes, edit is safer. Answers `{ version }`.",
		parameters: obj({ board: BoardId, task: TaskId, markdown: Description, version: int({ min: 0 }) }),
		structuredOutputSchema: obj({ version: int() }),
		execute: async ({ board, ...args }, _api, context) =>
			answered(await onBoard(board, "write", context, (ref, ctx) => ref.describe(args, ctx))),
	});
}

function remove() {
	return defineTool({
		name: "remove",
		description: `Deletes a task (${TASK_FROM}; ${BOARD_FROM}). Ask the person first. Answers \`{}\`.`,
		parameters: obj({ board: BoardId, task: TaskId }),
		structuredOutputSchema: obj({}),
		execute: async ({ board, ...args }, _api, context) => {
			await onBoard(board, "write", context, (ref, ctx) => ref.remove(args, ctx));
			return answered({});
		},
	});
}

/** Does `act` on `board` with what `tick` gives the agents there. */
function onBoard<const T extends "read" | "write", R>(
	board: BoardId,
	tick: T,
	context: Context,
	act: (ref: WithTicks<(typeof BoardKind)["contract"], [T]>, ctx: Ctx<PiRoamPrincipal>) => Promise<R>,
): Promise<R> {
	return chord(async (ctx) => act(await getThingWith(BoardKind, board, tick, ctx), ctx), context);
}

/** A board's list now, read once (a list member has a value only while watched). */
async function rowsOf<Row extends Task | Attachment>(
	list: Watchable<ListOf<Row>>,
	context: Context,
): Promise<readonly Row[]> {
	const { context: watching, cancel } = withCancel(context);
	try {
		const handle = await list.watch(watching);
		return handle.value.rows;
	} finally {
		cancel("read once");
	}
}
