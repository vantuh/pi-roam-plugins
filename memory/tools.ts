// The agents' two tools: `remember` changes the memory, `read` gives notes in full. The descriptions are for the model.
// Both only pass the call on to the server, which decides whether the caller may.

import { agentTool, arr, type Context, obj, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import { type MemoryId, MemoryKind, NOTE_LIMIT, Note, NoteOps } from "./contract.ts";
import { NOTE_RULES } from "./note-text.ts";

export const REMEMBER_TOOL = agentTool(MemoryKind.name, "remember");
export const READ_TOOL = agentTool(MemoryKind.name, "read");

type Work = Awaited<ReturnType<typeof getThingWith<typeof MemoryKind, "work">>>;
type CallContext = Parameters<Parameters<typeof chord>[0]>[0];
/** Calls the server in the name of this session. */
const call = <T>(memory: MemoryId, context: Context, fn: (server: Work, ctx: CallContext) => Promise<T>): Promise<T> =>
	chord(async (ctx) => fn(await getThingWith(MemoryKind, memory, "work", ctx), ctx), context);

export function rememberTool(memory: MemoryId) {
	return defineTool({
		name: REMEMBER_TOOL,
		direct: true,
		// Not for subagents: the server can't tell them from the session's own agent.
		scope: "main",
		description:
			"Changes the project memory in one batch, applied whole or not at all. Memory is for what a later session would get " +
			"wrong without it: how people here like to work, standing decisions with their reason, lessons from real incidents; " +
			"never what code, docs or git show, that something was started or landed, or a choice about one feature. Everyone who " +
			`reads the project's sessions can read it: no secrets. Limits: ${NOTE_RULES}. add needs kind, line and body; update ` +
			"changes the fields given; delete needs the slug alone.",
		parameters: obj({ ops: NoteOps }),
		structuredOutputSchema: str(),
		execute: async (args, _api, context) =>
			answered((await call(memory, context, (server, ctx) => server.remember(args, ctx))).said),
	});
}

export function readTool(memory: MemoryId) {
	return defineTool({
		name: READ_TOOL,
		direct: true,
		scope: "main",
		description:
			"Reads memories of this project in full: decisions, facts and lessons that no file holds, by the slugs in the index.",
		parameters: obj({ slugs: arr(str(), { min: 1, max: NOTE_LIMIT }) }),
		structuredOutputSchema: arr(Note),
		replay: "safe",
		execute: async (args, _api, context) =>
			answered([...(await call(memory, context, (server, ctx) => server.readNotes(args, ctx)))]),
	});
}
