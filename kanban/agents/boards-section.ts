// The agents' prompt section `kanban`: the open tasks of each board their session holds, and first those the session works
// on. Read from the boards' lists as they change.

import {
	agentKind,
	agentTool,
	BACKGROUND_CONTEXT,
	type ListOf,
	reportError,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { PromptSection } from "@earendil-works/pi-roam/v1/worker";
import type { HarnessPart, HeldThing, SessionObjects } from "@earendil-works/pi-roam/v1/worker/harness";
import { BoardKind, type Task } from "../contract.ts";

/**
 * The boards' part: a section listing each board's open tasks, read from the boards' lists as they change (followed
 * while the part stands: a list member has a value only while watched).
 */
export function boardsPart(things: readonly HeldThing<typeof BoardKind>[], session: string | undefined): HarnessPart {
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
export function sessionOf(here: SessionObjects["here"]): string | undefined {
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
