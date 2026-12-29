// The team on a session's worker. By what the session is in it (`mine`), its agents get their text, their tools and Main's
// memory: Main hands out work, a coordinator does one task. Any other session of the project gets nothing. Which of them
// may do what is decided on the server; here only `write` and `edit` are kept from Main.

import {
	arr,
	type Context,
	contribute,
	defineFacet,
	described,
	forbidden,
	lit,
	map,
	obj,
	oneOf,
	opt,
	str,
	unknown,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	chord,
	hook,
	type PromptSection,
	SystemEntry,
	ToolTask,
} from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	defineTool,
	getThingWith,
	type HarnessPart,
	type HeldThing,
	SessionHarness,
	SessionSettings,
	shownText,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { compacting } from "./agents/compact.ts";
import { indexIn, placeNote } from "./agents/note.ts";
import { coordinatorText, HELPER_TOOLS, MAIN, MEMORY_INTRO, NO_EDITS, REFUSED, SPAWN, tool } from "./agents/prompts.ts";
import { ROLE_NAMES, ROLES, taskOf, VERDICT } from "./agents/roles.ts";
import {
	Finding,
	Memory,
	MemoryOp,
	type Mine,
	OVER,
	Settings,
	SettingsChange,
	START,
	TaskId,
	type TeamId,
	TeamKind,
} from "./contract.ts";
import { teamPlugin } from "./plugin.ts";
import { indexLine, MEMORY_RULES } from "./store/memory.ts";

const MEMORY_KEY = "project_memory";
type Held = HeldThing<typeof TeamKind>;

/** What of `mine` the texts and tools here go by: a task's many steps give nothing anew. */
const toldBy = (mine: Mine) =>
	mine.kind === "coordinator"
		? JSON.stringify([mine.title, mine.target, mine.gitBranch, OVER.includes(mine.state)])
		: mine.kind;

export default defineFacet((host) => {
	// Registries are read from an object's `self`.
	contribute(host, teamPlugin.id("agent"), (part) => {
		const settings = part.registry(SessionSettings);
		const harness = part.registry(SessionHarness);
		const isMain = (conversation: string) => {
			const known = settings.value;
			return known?.known === true && known.main === conversation;
		};
		const isTop = (id: ConversationId) => isMain(conversationKey(id));
		const { compact, tasks } = compacting(() => harness.value, isMain);

		/** The memory's index, which stays as the model has it until its context is made anew: changes come as notes. */
		const memorySection = (held: Held, withNow: boolean): PromptSection => ({
			key: MEMORY_KEY,
			render: async ({ conversationId, read, shown }, context) => {
				if (!isTop(conversationId)) return undefined;
				const had = shownText(shown, MEMORY_KEY);
				const index = withTicks(held.ref, "read")?.memory.value;
				if (index === undefined) return had;
				const current = [
					MEMORY_INTRO,
					...(index.length === 0 ? ["(nothing yet)"] : index.map((each) => `- ${indexLine(each)}`)),
				].join("\n");
				const conversation = await harness.value?.durable.conversation(conversationId, context);
				if (conversation === undefined) return had ?? current;
				const view = await conversation.context(context);
				const anew =
					view.head !== undefined &&
					!view.entries.some((entry) => SystemEntry.is(entry) && entry.id > view.head!.id);
				const text = had === undefined || anew ? current : had;
				const now = () =>
					chord(async (ctx) => (await getThingWith(TeamKind, held.thing, "work", ctx)).now({}, ctx), context).then(
						({ said }) => said,
					);
				const told = { shown: indexIn(text), index: indexIn(current), ...(withNow && { now }) };
				await placeNote(conversation, view, told, read, context);
				return text;
			},
		});

		const words = (text: string): PromptSection => ({
			key: "team",
			render: ({ conversationId }) => (isTop(conversationId) ? text : undefined),
		});

		/** Keeps Main and its helpers from editing, and gives a helper started without a list only what one needs. */
		const guard = (main: boolean) =>
			hook(ToolTask, {
				beforeTool: async ({ name, arguments: args }) => {
					if (main && REFUSED.includes(name)) return { block: NO_EDITS };
					if (name !== SPAWN || args.tools !== undefined || args.context === "fork") return undefined;
					const tools = HELPER_TOOLS.filter((each) => !main || !REFUSED.includes(each));
					return { arguments: { ...args, tools } };
				},
			});
		const guards = { main: [guard(true)], coordinator: [guard(false)] };

		thingHarness(part, TeamKind, (things): HarnessPart => {
			const held = things.at(-1);
			const read = held && withTicks(held.ref, "read");
			if (held === undefined || read === undefined) return { tasks };
			const { thing: team } = held;
			const mine = read.mine.value;
			const again = againWhen([read.mine], toldBy);
			if (mine.kind === "none") return { tasks, again };
			if (mine.kind === "main")
				return {
					tasks,
					again,
					description:
						"Yours alone: start, conclude and follow the project's tasks, set how they land, helpers in a role.",
					tools: [
						remember(team),
						memory(team),
						compact,
						start(team),
						conclude(team, true),
						wait(team),
						configure(team),
						proposeMr(team),
						role(held),
					],
					hooks: guards.main,
					prompt: [words(MAIN), memorySection(held, true)],
				};
			return {
				tasks,
				again,
				description: "This task's own: helpers in a role, waiting for another task.",
				tools: [
					{ ...submit(team), direct: true },
					{ ...conclude(team, false), direct: true },
					memory(team),
					wait(team),
					role(held),
					verdict(team, isTop),
				],
				hooks: guards.coordinator,
				prompt: [
					words(coordinatorText(mine as Extract<Mine, { kind: "coordinator" }>)),
					memorySection(held, false),
				],
			};
		});
	});
});

const work = <T>(
	team: TeamId,
	context: Context,
	fn: (
		ref: Awaited<ReturnType<typeof getThingWith<typeof TeamKind, "work">>>,
		ctx: Parameters<Parameters<typeof chord>[0]>[0],
	) => Promise<T>,
): Promise<T> => chord(async (ctx) => fn(await getThingWith(TeamKind, team, "work", ctx), ctx), context);

const SAID = str();
const said = (value: { readonly said: string }) => answered(value.said);

function remember(team: TeamId) {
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

function memory(team: TeamId) {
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

function start(team: TeamId) {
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

function conclude(team: TeamId, byMain: boolean) {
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

function wait(team: TeamId) {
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

function configure(team: TeamId) {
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

function proposeMr(team: TeamId) {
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

function submit(team: TeamId) {
	return defineTool({
		name: tool("submit"),
		scope: "main",
		description:
			"Hands this task's committed work to the lander: it becomes one commit on the target, the checks run on it, and then " +
			"the person is asked. Refused while something isn't committed, or code isn't reviewed as it is now.",
		parameters: obj({
			message: described(
				str({ min: 1, max: 4_000 }),
				"The commit message on the target, by this repository's conventions (`git log`): no names of people, private words or secrets",
			),
			summary: described(
				str({ min: 1, max: 6_000 }),
				"What the person reads before they decide, in their language, short Markdown: what they have afterwards, how you know it works, what wasn't tried, risks",
			),
			note: opt(
				described(str({ max: 6_000 }), "What only Main should know: how the task changed, what is still to do"),
			),
		}),
		structuredOutputSchema: SAID,
		execute: async (args, _api, context) => said(await work(team, context, (ref, ctx) => ref.submit(args, ctx))),
	});
}

/** For the task's reviewer: the server can't tell a session's conversations apart, so the coordinator's own is refused here. */
function verdict(team: TeamId, isTop: (id: ConversationId) => boolean) {
	return defineTool({
		name: VERDICT,
		direct: true,
		description:
			"For a reviewer alone: records its verdict on this task's code up to `commit`. `findings`: all that are open, empty when there are none.",
		parameters: obj({
			commit: described(str({ min: 4, max: 64 }), "The last commit you read"),
			findings: arr(Finding, { max: 100 }),
		}),
		structuredOutputSchema: SAID,
		execute: async (args, { conversationId }, context) => {
			if (isTop(conversationId))
				throw forbidden("team: a reviewer records its verdict, never the coordinator itself");
			return said(await work(team, context, (ref, ctx) => ref.verdict(args, ctx)));
		},
	});
}

function role({ thing: team }: Held) {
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
