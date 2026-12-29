// The board kind on a session's worker: the agents' tools (list, read, attachment, attach, add, update, edit, write,
// remove) and a prompt section with the open tasks of each board the session's agents hold (a project's board reaches
// every session in it). Where no board reaches the session, neither: the part withholds the kind's tools and gives no
// section, so a project without a board costs the agent nothing.

import {
	agentKind,
	agentTool,
	arr,
	BACKGROUND_CONTEXT,
	type Context,
	contribute,
	defineFacet,
	described,
	int,
	type ListOf,
	obj,
	opt,
	reportError,
	str,
	type Watchable,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	chord,
	type ExecutionEnv,
	type ImageProcessor,
	type PromptSection,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { MachineUploads } from "@earendil-works/pi-roam/v1/worker/environments";
import {
	answered,
	defineTool,
	getThingWith,
	type HarnessPart,
	type HeldThing,
	type SessionObjects,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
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
} from "./contract.ts";
import { localFile, shrunkBy } from "./local-file.ts";
import { kanbanPlugin } from "./plugin.ts";
import { saveCopy } from "./saved-copy.ts";
import { attachFile, bytesOf } from "./transfer.ts";

const BOARD_FROM = "`board` from the kanban section of your prompt";
const TASK_FROM = `\`task\` from the kanban section or ${agentTool(BoardKind.name, "list")}`;

const DESCRIPTION =
	"Kanban boards: a project's tasks in columns todo, doing, review, done, each with a Markdown description.";

const INSTRUCTIONS = [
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

export default defineFacet((host, self) => {
	// Registries are read from an object's `self`, once the environments plugin serves its own: only the tools for files
	// wait.
	let folder: Folder | undefined;
	let images: ImageProcessor | undefined;
	contribute(host, kanbanPlugin.id("uploads"), (self) => {
		const uploads = self.registry(MachineUploads);
		const { session, images: own } = self.registry(WorkerRuntime).value;
		images = own;
		folder = async (env, context) => `${await uploads.value.folder(env, context)}/${session}`;
	});
	thingTools(self, BoardKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		tools: () => [
			list(),
			read(),
			attachment(() => folder),
			attach(() => images),
			add(),
			update(),
			edit(),
			write(),
			remove(),
		],
	});
	thingHarness(self, BoardKind, (things, objects) =>
		things.length === 0 ? WITHHELD : boardsPart(things, sessionOf(objects.here)),
	);
});

/** The session's folder in the uploads folder of the machine `env` works on, where a composer's uploads land. */
type Folder = (env: ExecutionEnv, context: Context) => Promise<string>;

/** No board reaches the session: no tools, no section. */
const WITHHELD: HarnessPart = { kindTools: "withheld" };

/**
 * The boards' part: a section listing each board's open tasks, read from the boards' lists as they change (followed
 * while the part stands: a list member has a value only while watched).
 */
function boardsPart(things: readonly HeldThing<typeof BoardKind>[], session: string | undefined): HarnessPart {
	const latest = new Map<string, ListOf<Task>>();
	return {
		prompt: [boardsSection(things, latest, session)],
		again: () => {
			const { context, cancel } = withCancel(BACKGROUND_CONTEXT);
			for (const { thing, ref } of things) {
				const tasks = withTicks(ref, "read")?.tasks;
				if (tasks === undefined) continue;
				tasks
					.watch(context)
					.then((handle) => {
						latest.set(thing, handle.value);
						handle.start(async (call) => {
							if (call.kind === "value") latest.set(thing, call.value);
						});
					})
					.catch((error: unknown) => {
						if (context.abortSignal?.aborted !== true) reportError("kanban: a board's tasks", error, context);
					});
			}
			return () => cancel("the part was given again");
		},
	};
}

/** At most this many open tasks per board in the section; the rest through `list`. */
const SHOWN = 30;

/** This session's id (its workspace's), once its info is read. */
function sessionOf(here: SessionObjects["here"]): string | undefined {
	const info = here.info.value;
	return info.present ? info.workspace : undefined;
}

function boardsSection(
	things: readonly HeldThing<typeof BoardKind>[],
	latest: ReadonlyMap<string, ListOf<Task>>,
	session: string | undefined,
): PromptSection {
	return {
		key: "kanban",
		render: () => {
			// The tasks this session works on: the one it was started for, or those handed to a lasting one.
			const mine = things.flatMap(({ thing }) =>
				(latest.get(thing)?.rows ?? [])
					.filter(
						({ session: at, column }) =>
							session !== undefined && at === session && (column === "doing" || column === "review"),
					)
					.map(({ task, title, column }) => `- ${oneLine(title)} (board ${thing}, task ${task}; ${column})`),
			);
			const working =
				mine.length === 0 ? [] : ["With this session now (each belongs in `review` once it is finished):", ...mine];
			const blocks = things.map(({ thing, ref }) => {
				const tasks = latest.get(thing)?.rows;
				const head = `Board ${oneLine(ref.name.value)} (board ${thing})`;
				if (tasks === undefined) return `${head}: tasks loading; ${agentTool(BoardKind.name, "list")} gives them.`;
				const open = tasks.filter((task) => task.column !== "done");
				const done = tasks.length - open.length;
				const lines = open
					.slice(0, SHOWN)
					.map(({ task, title, column }) => `- ${oneLine(title)} (task ${task}; ${column})`);
				const more = open.length > SHOWN ? [`- … ${open.length - SHOWN} more open`] : [];
				return [`${head}: ${open.length} open, ${done} done.`, ...lines, ...more].join("\n");
			});
			return [
				`Kanban (${agentKind(BoardKind.name)}): the boards here and their open tasks.`,
				...working,
				...blocks,
			].join("\n");
		},
	};
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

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
				await chord(async (ctx) => {
					const ref = await getThingWith(BoardKind, board, "read", ctx);
					const rows = await rowsOf(ref.tasks, ctx);
					return { tasks: rows.map(({ task, title, column, session }) => ({ task, title, column, session })) };
				}, context),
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
				await chord(async (ctx) => {
					const ref = await getThingWith(BoardKind, board, "read", ctx);
					const found = (await rowsOf(ref.tasks, ctx)).find((row) => row.task === task);
					if (found === undefined) throw new Error(`kanban: no task ${task} on board ${board}`);
					const attachments = (await rowsOf(ref.attachments, ctx))
						.filter((row) => row.task === task && row.received === row.size)
						.map(({ attachment, name, type, size }) => ({ attachment, name, type, size }));
					const { title, column, description: markdown, version } = found;
					return { title, column, markdown, version, attachments };
				}, context),
			),
	});
}

function attachment(folderNow: () => Folder | undefined) {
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
			const folder = folderNow();
			if (env === undefined || folder === undefined)
				throw new Error("kanban: an attachment needs a machine to be written to; none here");
			const { file, bytes } = await chord(async (ctx) => {
				const ref = await getThingWith(BoardKind, board, "read", ctx);
				const file = (await rowsOf(ref.attachments, ctx)).find((row) => row.attachment === attachment);
				if (file === undefined) throw new Error(`kanban: no attachment ${attachment} on board ${board}`);
				if (file.received < file.size) throw new Error(`kanban: ${file.name} is still being uploaded`);
				return { file, bytes: await bytesOf(ref, file, ctx) };
			}, context);
			return answered({ path: await saveCopy(env, await folder(env, context), file, bytes, context) });
		},
	});
}

function attach(imagesNow: () => ImageProcessor | undefined) {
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
			const images = imagesNow();
			if (env === undefined || images === undefined)
				throw new Error("kanban: a file to attach needs a machine to be read from; none here");
			const file = await shrunkBy(images, await localFile(env, path, name, context));
			const attachment = await chord(
				async (ctx) => attachFile(await getThingWith(BoardKind, board, "write", ctx), task, file, ctx),
				context,
			);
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
			answered(
				await chord(async (ctx) => (await getThingWith(BoardKind, board, "write", ctx)).add(args, ctx), context),
			),
	});
}

function update() {
	return defineTool({
		name: "update",
		description: `Sets a task's \`title\` and/or \`column\` (${TASK_FROM}; ${BOARD_FROM}). Answers \`{}\`.`,
		parameters: obj({ board: BoardId, task: TaskId, title: opt(Title), column: opt(Column) }),
		structuredOutputSchema: obj({}),
		execute: async ({ board, ...args }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(BoardKind, board, "write", ctx)).update(args, ctx), context);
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
			answered(
				await chord(async (ctx) => (await getThingWith(BoardKind, board, "write", ctx)).edit(args, ctx), context),
			),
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
			answered(
				await chord(
					async (ctx) => (await getThingWith(BoardKind, board, "write", ctx)).describe(args, ctx),
					context,
				),
			),
	});
}

function remove() {
	return defineTool({
		name: "remove",
		description: `Deletes a task (${TASK_FROM}; ${BOARD_FROM}). Ask the person first. Answers \`{}\`.`,
		parameters: obj({ board: BoardId, task: TaskId }),
		structuredOutputSchema: obj({}),
		execute: async ({ board, ...args }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(BoardKind, board, "write", ctx)).remove(args, ctx), context);
			return answered({});
		},
	});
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
