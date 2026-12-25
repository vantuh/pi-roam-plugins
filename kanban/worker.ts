// The board kind on a session's worker: the agents' tools (list, read, add, update, edit, write, remove) and a prompt
// section with the open tasks of each board the session's agents hold (a project's board reaches every session in it).
// Where no board reaches the session, neither: the part withholds the kind's tools and gives no section, so a project
// without a board costs the agent nothing.

import {
	agentKind,
	agentTool,
	arr,
	BACKGROUND_CONTEXT,
	type Context,
	defineFacet,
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
import { chord, type PromptSection } from "@earendil-works/pi-roam/v1/worker";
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
import { BoardId, BoardKind, Column, Description, DescriptionEdits, type Task, TaskId, Title } from "./contract.ts";

const BOARD_FROM = "`board` from the kanban section of your prompt";
const TASK_FROM = `\`task\` from the kanban section or ${agentTool(BoardKind.name, "list")}`;

const DESCRIPTION =
	"Kanban boards: a project's tasks in columns todo, doing, review, done, each with a Markdown description.";

const INSTRUCTIONS = [
	"A board belongs to a project and every session in it sees it. A task's column is its status: `todo` not started, " +
		"`doing` being worked on, `review` finished and waiting for a person to look, `done` accepted.",
	"When you start on a task move it to `doing`; when you finish, to `review` (a person moves it to `done`). Keep what " +
		"you learn in its description with edit (exact replacements) so the next session finds it.",
	"People edit descriptions too: read a task right before writing its whole description.",
].join("\n");

export default defineFacet((_host, self) => {
	thingTools(self, BoardKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		tools: () => [list(), read(), add(), update(), edit(), write(), remove()],
	});
	thingHarness(self, BoardKind, (things, objects) =>
		things.length === 0 ? WITHHELD : boardsPart(things, sessionOf(objects.here)),
	);
});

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
			// The tasks taken into work in this session (its first message named them): what it is for.
			const mine = things.flatMap(({ thing }) =>
				(latest.get(thing)?.rows ?? [])
					.filter((task) => session !== undefined && task.session === session)
					.map(({ task, title, column }) => `- ${oneLine(title)} (board ${thing}, task ${task}; ${column})`),
			);
			const working =
				mine.length === 0
					? []
					: ["This session was started to work on (move it to `review` when finished):", ...mine];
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
		description: `Reads a task (${TASK_FROM}) of a board (${BOARD_FROM}): its title, column, description and the description's version. Answers \`{ title, column, markdown, version }\`.`,
		parameters: obj({ board: BoardId, task: TaskId }),
		structuredOutputSchema: obj({ title: str(), column: Column, markdown: str(), version: int() }),
		replay: "safe",
		execute: async ({ board, task }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const ref = await getThingWith(BoardKind, board, "read", ctx);
					const found = (await rowsOf(ref.tasks, ctx)).find((row) => row.task === task);
					if (found === undefined) throw new Error(`kanban: no task ${task} on board ${board}`);
					return { title: found.title, column: found.column, markdown: found.description, version: found.version };
				}, context),
			),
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

/** A board's tasks now, read once (a list member has a value only while watched). */
async function rowsOf(tasks: Watchable<ListOf<Task>>, context: Context): Promise<readonly Task[]> {
	const { context: watching, cancel } = withCancel(context);
	try {
		const handle = await tasks.watch(watching);
		return handle.value.rows;
	} finally {
		cancel("read once");
	}
}
