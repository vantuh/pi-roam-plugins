// The tools Main and a coordinator both have: reading memories, ending a task, waiting for another, preparing a helper. And
// how every tool of the team calls the server (`work`), which decides whether the caller may.

import { arr, type Context, described, lit, map, obj, oneOf, opt, str, unknown } from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, type HeldThing } from "@earendil-works/pi-roam/v1/worker/harness";
import { Memory, TaskId, type TeamId, TeamKind } from "../contract.ts";
import { SPAWN, tool } from "./prompts.ts";
import { ROLE_NAMES, ROLES, taskOf } from "./roles.ts";

export type Held = HeldThing<typeof TeamKind>;

export const work = <T>(
	team: TeamId,
	context: Context,
	fn: (
		ref: Awaited<ReturnType<typeof getThingWith<typeof TeamKind, "work">>>,
		ctx: Parameters<Parameters<typeof chord>[0]>[0],
	) => Promise<T>,
): Promise<T> => chord(async (ctx) => fn(await getThingWith(TeamKind, team, "work", ctx), ctx), context);

export const SAID = str();
export const said = (value: { readonly said: string }) => answered(value.said);

export function memory(team: TeamId) {
	return defineTool({
		name: tool("memory"),
		direct: true,
		scope: "main",
		description:
			"Reads memories of this project in full: decisions, facts and lessons that no file holds, by the slugs in the index.",
		parameters: obj({ slugs: arr(str(), { min: 1, max: 150 }) }),
		structuredOutputSchema: arr(Memory),
		replay: "safe",
		execute: async (args, _api, context) =>
			answered([...(await work(team, context, (ref, ctx) => ref.readMemories(args, ctx)))]),
	});
}

export function conclude(team: TeamId, byMain: boolean) {
	return defineTool({
		name: tool("conclude"),
		scope: "main",
		description: byMain
			? "Ends a task that won't land, stopping its coordinator. What it committed stays on its git branch."
			: "Ends this task without a landing: an assessment, with the whole report as `note`, or work that isn't wanted. Main reads the note.",
		parameters: obj({
			task: opt(described(TaskId, "The task's id: Main names it; a coordinator leaves it out, for its own")),
			note: described(str({ min: 1, max: 10_000 }), "Why it ends, or the whole report, Markdown"),
		}),
		structuredOutputSchema: SAID,
		execute: async (args, _api, context) => said(await work(team, context, (ref, ctx) => ref.conclude(args, ctx))),
	});
}

export function wait(team: TeamId) {
	return defineTool({
		name: tool("wait"),
		scope: "main",
		description:
			"Records that a task can't go on before task `other` is over: `task` for Main, a coordinator's own when left out. It " +
			"doesn't count as stopped then, and is woken once the other one landed or ended. The call itself waits for nothing.",
		parameters: obj({
			task: opt(described(TaskId, "The task that waits; left out: your own")),
			other: described(TaskId, "The task it waits for"),
		}),
		structuredOutputSchema: SAID,
		execute: async (args, _api, context) => said(await work(team, context, (ref, ctx) => ref.waitFor(args, ctx))),
	});
}

export function role({ thing: team }: Held) {
	return defineTool({
		name: tool("role"),
		scope: "main",
		description:
			`Prepares a helper: answers the arguments for ${SPAWN}, to which you add its name:\n` +
			`return await tools.${SPAWN}({ name: "review-1", ...await tools.${tool("role")}({ role: "reviewer", task: "…" }) });\n` +
			"reviewer: reads a commit range (name it, and what the change should do), records its verdict and reports by message. " +
			"tester: tries something on a running app; the call answers { result: { verdict, evidence, steps } }. scout: answers one " +
			"question about the code, { text }. worker and designer: make one commit in your folder and report by message. Add to " +
			"`tools` what the task needs, such as a browser's namespace.",
		parameters: obj({
			role: oneOf(...ROLE_NAMES),
			task: described(str({ min: 1, max: 100_000 }), "Everything it needs to know: it sees nothing else"),
		}),
		structuredOutputSchema: obj({
			task: str(),
			tools: arr(str()),
			model: opt(ModelChoice),
			once: opt(lit(true)),
			schema: opt(map(unknown())),
		}),
		replay: "safe",
		execute: async ({ role, task }, _api, context) => {
			const { models } = await work(team, context, async (ref) => ref.settings.value);
			const { tools, once, schema } = ROLES[role];
			const model = models[role];
			return answered({
				task: taskOf(role, task),
				tools: [...tools],
				...(model && { model }),
				...(once && { once }),
				...(schema && { schema }),
			});
		},
	});
}
