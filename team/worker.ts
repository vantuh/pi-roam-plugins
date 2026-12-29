// The team on a session's worker. By what the session is in it (`mine`), its agents get their text, their tools and Main's
// memory: Main hands out work, a coordinator does one task. Any other session of the project gets nothing. Which of them
// may do what is decided on the server; here only `write` and `edit` are kept from Main.

import { contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type ConversationId, hook, type PromptSection, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	type HarnessPart,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { compacting } from "./agents/compact.ts";
import { submit, verdict } from "./agents/coordinator-tools.ts";
import { configure, proposeMr, remember, start } from "./agents/main-tools.ts";
import { memorySection } from "./agents/memory-section.ts";
import { coordinatorText, HELPER_TOOLS, MAIN, NO_EDITS, REFUSED, SPAWN } from "./agents/prompts.ts";
import { conclude, memory, role, wait } from "./agents/shared-tools.ts";
import { type Mine, OVER, TeamKind } from "./contract.ts";
import { teamPlugin } from "./plugin.ts";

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
					prompt: [words(MAIN), memorySection(held, true, isTop, () => harness.value)],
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
					memorySection(held, false, isTop, () => harness.value),
				],
			};
		});
	});
});
