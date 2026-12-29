// The tools only Main has: writing the memory, starting a task, setting how work lands, proposing a feature's merge
// request. Its `compact` is in `compact.ts`.

import { arr, described, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { MemoryOp, Settings, SettingsChange, START, TaskId, type TeamId } from "../contract.ts";
import { MEMORY_RULES } from "../memory-text.ts";
import { tool } from "./prompts.ts";
import { SAID, said, work } from "./shared-tools.ts";

export function remember(team: TeamId) {
	return defineTool({
		name: tool("remember"),
		direct: true,
		scope: "main",
		description:
			"Changes the project memory in one batch, applied whole or not at all. Memory is for what a later session would get " +
			"wrong without it: how people here like to work, standing decisions with their reason, lessons from real incidents; " +
			"never what code, docs or git show, that something was started or landed, or a choice about one feature. Everyone who " +
			`reads the project's sessions can read it: no secrets. Limits: ${MEMORY_RULES}. add needs kind, line and body; update ` +
			"changes the fields given; delete needs the slug alone.",
		parameters: obj({ ops: arr(MemoryOp, { min: 1, max: 50 }) }),
		structuredOutputSchema: SAID,
		execute: async (args, _api, context) => said(await work(team, context, (ref, ctx) => ref.remember(args, ctx))),
	});
}

export function start(team: TeamId) {
	return defineTool({
		name: tool("start"),
		scope: "main",
		description:
			"Starts a task: a coordinator in a new session and a git worktree of its own does `prompt`, and nothing else is known " +
			"to it. Answers `{ task, target }` at once; a message wakes you when it landed, stopped or was concluded.",
		parameters: obj({
			title: described(START.title, "What will be different, in a few plain words: people know the task by it"),
			prompt: described(START.prompt, "The whole brief, Markdown"),
			feature: opt(
				described(
					str({ min: 1, max: 80 }),
					"In feature mode: the feature's name, new or one under way; else leave it out",
				),
			),
		}),
		structuredOutputSchema: obj({ task: TaskId, target: str() }),
		// The same call again answers the task it started.
		replay: "safe",
		execute: async (args, api, context) =>
			answered(await work(team, context, (ref, ctx) => ref.start({ ...args, call: `${api.taskId}` }, ctx))),
	});
}

export function configure(team: TeamId) {
	return defineTool({
		name: tool("configure"),
		scope: "main",
		description:
			"Reads how this project's tasks land and which model each part of the team runs on, and changes what you give; the " +
			"rest stays. `mode` main: tasks land on `target`; feature: on branches named by `pattern`, made from `base` of " +
			"`remote`. `setup` and `checks` are whole lists of commands for bash on this machine ($TEAM_REPO is the project's " +
			"folder); try one before you set it. `models` only when a person asks: ids from `pi__providers__model_provider__models({})`; " +
			"the roles you name change from their next start on. Tell the people here what changed.",
		parameters: obj({ change: opt(SettingsChange) }),
		structuredOutputSchema: Settings,
		execute: async ({ change }, _api, context) =>
			answered(await work(team, context, (ref, ctx) => ref.configure({ change: change ?? {} }, ctx))),
	});
}

export function proposeMr(team: TeamId) {
	return defineTool({
		name: tool("propose_mr"),
		scope: "main",
		description:
			"In feature mode, once all of a feature landed on its branch: asks a person here whether to push it and open its merge " +
			"request. After a yes the plugin does both; a message says what came of it.",
		parameters: obj({
			feature: described(str({ min: 1, max: 200 }), "The feature's name, as in start"),
			title: described(str({ min: 1, max: 200 }), "The merge request's title, by the project's conventions"),
			description: described(
				str({ max: 20_000 }),
				"Its description, Markdown: what changes and why, how it was checked",
			),
		}),
		structuredOutputSchema: SAID,
		execute: async (args, _api, context) => said(await work(team, context, (ref, ctx) => ref.proposeMr(args, ctx))),
	});
}
