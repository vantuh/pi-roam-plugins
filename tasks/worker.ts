// The task kind on a session's worker: the agents' tools (make, read, update, edit, write), what a mentioned task
// expands to, and a prompt section listing the open tasks the session's agents hold (the session's own and those of the
// places above it: a project's tasks reach every session in it).

import {
	agentKind,
	agentTool,
	type Ctx,
	defineFacet,
	obj,
	opt,
	type PiRoamPrincipal,
	type Reference,
	str,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { chord, type PromptSection } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	type HeldThing,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type Budget, thingMention } from "@earendil-works/pi-roam/v1/worker/mentions";
import { Description, DescriptionEdits, PRIORITIES, Priority, Status, TaskId, TaskKind } from "./contract.ts";
import { MakeArgs, TaskMaking } from "./making.ts";

const READ = agentTool(TaskKind.name, "read");
const UPDATE = agentTool(TaskKind.name, "update");

const DESCRIPTION =
	"Tasks: a project's to-dos, each a thing with a status (todo, research, doing, done), a priority and a Markdown " +
	"description.";

const INSTRUCTIONS = [
	"A task's name is its title. Its status says what to do with it: `todo` not started, `research` look into it and " +
		"report (read code, run read-only commands, write findings into its description) but change nothing yet, " +
		"`doing` work on it, `done` finished. Priorities, highest first: highest, high, medium, low, lowest.",
	"When a person points you at a task (a mention, its name), follow its status: on `research` never edit files or " +
		`commit; ask before moving it on. Set \`doing\` when you start working on one and \`done\` when it is finished, with ${UPDATE}.`,
	"Keep what you learn in its description with edit (exact replacements) so the next session finds it; read it right " +
		"before, people may type in it.",
	"make puts a task in the nearest project above your session unless you name another place on your session's " +
		`path (the session itself included). Show a new one with ${agentTool(Workspace.name, "open")}. Rename or remove ` +
		"one with the things tools.",
].join("\n");

export default defineFacet((_host, self) => {
	thingTools(self, TaskKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		tools: () => [make(), read(), update(), edit(), write()],
	});
	thingHarness(self, TaskKind, (things) => ({ prompt: [openTasks(things)] }));
	thingMention(self, TaskKind, { expand: taskText });
});

const TASK_FROM = `\`task\` from the open tasks section, ${agentTool(Workspace.name, "things")} or a make's answer`;

/** The open tasks the agents hold, highest priority first; none: no section. */
export function openTasks(things: readonly HeldThing<typeof TaskKind>[]): PromptSection {
	return {
		key: "tasks",
		render: () => {
			const open = things.flatMap(({ thing, ref }) => {
				const read = withTicks(ref, "read");
				if (read === undefined) return [];
				const status = read.status.value;
				if (status === "done") return [];
				return [{ thing, name: ref.name.value, status, priority: read.priority.value }];
			});
			if (open.length === 0) return undefined;
			open.sort(
				(a, b) =>
					PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
					a.name.localeCompare(b.name) ||
					a.thing.localeCompare(b.thing),
			);
			const lines = open.map(
				({ thing, name, status, priority }) => `- ${oneLine(name)} (task ${thing}; ${status}, ${priority})`,
			);
			return [
				`Open tasks here (${agentKind(TaskKind.name)}; ${READ} gives one's description). A task on research is ` +
					"for looking into only: change nothing for it.",
				...lines,
			].join("\n");
		},
	};
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

const ENCODER = new TextEncoder();

/** A mentioned task: its status, priority and description from the start, within `budget`. */
async function taskText(task: Reference<typeof TaskKind.contract>, budget: Budget, ctx: Ctx<PiRoamPrincipal>) {
	const read = withTicks(task, "read");
	if (read === undefined) return { kind: "unavailable" } as const;
	const { markdown } = await read.readText({}, ctx);
	const head = `Status: ${read.status.value}. Priority: ${read.priority.value}.${
		read.status.value === "research" ? " Research only: look into it, change nothing." : ""
	}\nDescription:`;
	const lines = markdown === "" ? ["(empty)"] : markdown.split("\n");
	const kept: string[] = [];
	let bytes = ENCODER.encode(head).length;
	for (const line of lines) {
		bytes += ENCODER.encode(line).length + 1;
		if (bytes > budget.bytes || kept.length === budget.lines - 2) break;
		kept.push(line);
	}
	const content = [{ type: "text" as const, text: `${head}\n${kept.join("\n")}` }];
	if (kept.length === lines.length) return { kind: "expanded", content } as const;
	return { kind: "expanded", content, cut: `${lines.length - kept.length} more lines; ${READ} gives them` } as const;
}

function make() {
	return defineTool({
		name: "make",
		description:
			"Makes a task titled `name` in the nearest project above your session (every session in it sees the task), " +
			"or at `workspace`: your session or a place above it, from " +
			`${agentTool(Workspace.name, "workspaces")}. \`status\` todo and \`priority\` medium when left out; ` +
			"`description` in Markdown. Answers `{ task, workspace }`: where it was made.",
		parameters: MakeArgs,
		structuredOutputSchema: obj({ task: TaskId, workspace: WorkspaceId }),
		execute: async (args, _api, context) =>
			answered(await chord(async (ctx) => (await ctx.get(TaskMaking, {})).make(args, ctx), context)),
	});
}

function read() {
	return defineTool({
		name: "read",
		description: `Reads a task (${TASK_FROM}): its status, priority and whole description. Answers \`{ status, priority, markdown }\`.`,
		parameters: obj({ task: TaskId }),
		structuredOutputSchema: obj({ status: Status, priority: Priority, markdown: str() }),
		replay: "safe",
		execute: async ({ task }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const ref = await getThingWith(TaskKind, task, "read", ctx);
					const { markdown } = await ref.readText({}, ctx);
					return { status: ref.status.value, priority: ref.priority.value, markdown };
				}, context),
			),
	});
}

function update() {
	return defineTool({
		name: "update",
		description: `Sets a task's \`status\` and/or \`priority\` (${TASK_FROM}). Answers \`{}\`.`,
		parameters: obj({ task: TaskId, status: opt(Status), priority: opt(Priority) }),
		structuredOutputSchema: obj({}),
		execute: async ({ task, status, priority }, _api, context) => {
			await chord(async (ctx) => {
				const ref = await getThingWith(TaskKind, task, "write", ctx);
				if (status !== undefined) await ref.setStatus({ status }, ctx);
				if (priority !== undefined) await ref.setPriority({ priority }, ctx);
			}, context);
			return answered({});
		},
	});
}

function edit() {
	return defineTool({
		name: "edit",
		description:
			`Applies \`edits\` to a task's description (${TASK_FROM}) as it is now, in order: each \`old\` must occur ` +
			"exactly once, or nothing changes. Answers `{}`.",
		parameters: obj({ task: TaskId, edits: DescriptionEdits }),
		structuredOutputSchema: obj({}),
		execute: async ({ task, edits }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(TaskKind, task, "write", ctx)).edit({ edits }, ctx), context);
			return answered({});
		},
	});
}

function write() {
	return defineTool({
		name: "write",
		description:
			`Replaces a task's whole description (${TASK_FROM}) with \`markdown\`; read it right before (people may be ` +
			"typing). For a few changes, edit is safer. Answers `{}`.",
		parameters: obj({ task: TaskId, markdown: Description }),
		structuredOutputSchema: obj({}),
		execute: async ({ task, markdown }, _api, context) => {
			await chord(
				async (ctx) => (await getThingWith(TaskKind, task, "write", ctx)).writeText({ markdown }, ctx),
				context,
			);
			return answered({});
		},
	});
}
