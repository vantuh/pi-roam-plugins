// The worker's way in: Pi Roam loads this file in the process of each session, where its agents run. It gives them
// their instructions and their tools, by what the session is in the team: Main, the coordinator of a task, or nothing.
// Who may do what is decided on the server. Refused here is only what the server can't see: that Main and its helpers
// use `write` and `edit`, and what a tool checks by its conversation.

import { contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type ConversationId, hook, type PromptSection, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import {
	againAll,
	againWhen,
	type HarnessPart,
	HeldThings,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { MemoryKind } from "../memory/contract.ts";
import { makeCompaction } from "./agents/compact.ts";
import { submitTool, verdictTool } from "./agents/coordinator-tools.ts";
import { configureTool, proposeMergeRequestTool, startTool } from "./agents/main-tools.ts";
import { overviewNote } from "./agents/overview-note.ts";
import { coordinatorText, HELPER_TOOLS, mainText, NO_EDITS, REFUSED_TOOLS, SPAWN_TOOL } from "./agents/prompts.ts";
import { callTeam, concludeTool, roleTool, waitTool } from "./agents/shared-tools.ts";
import { FINAL_STATES, type SessionRole, TeamKind } from "./contract.ts";
import { teamPlugin } from "./plugin.ts";

/**
 * What the instructions and tools depend on. Only when this changes are they made anew: a task goes through many
 * states, and new instructions would have the model read the whole conversation again.
 */
const textsDependOn = (role: SessionRole) =>
	role.kind === "coordinator"
		? JSON.stringify([role.title, role.target, role.gitBranch, FINAL_STATES.includes(role.state)])
		: role.kind;

export default defineFacet((host) => {
	// Pi Roam lets only an object it knows by name read its registries (`part.registry`), so everything stands in one.
	contribute(host, teamPlugin.id("agent"), (part) => {
		const settings = part.registry(SessionSettings);
		const harness = part.registry(SessionHarness);
		const held = part.registry(HeldThings);
		/**
		 * Whether a conversation is the session's own, not that of a subagent in it. Pi Roam calls it the session's main
		 * conversation; that has nothing to do with the agent Main.
		 */
		const isTopKey = (conversation: string) => {
			const known = settings.value;
			return known?.known === true && known.main === conversation;
		};
		const isTopConversation = (id: ConversationId) => isTopKey(conversationKey(id));
		const { compact: compactTool, tasks } = makeCompaction(() => harness.value, isTopKey);

		/** The team's instructions, for the session's own conversation: subagents get theirs with their task. */
		const textSection = (text: string): PromptSection => ({
			key: "team",
			render: ({ conversationId }) => (isTopConversation(conversationId) ? text : undefined),
		});

		/** Whether the project's memory (`../memory`) reaches this session. */
		const hasMemory = (holding: typeof held.value) =>
			holding?.things.get(MemoryKind.name)?.some(({ depth }) => depth === 1) === true;

		/**
		 * Looks at each tool call before it runs. In Main's session (`main`) it refuses the tools that edit files, also
		 * to its helpers. And a helper that is started without a list of tools gets the few it needs, not all its starter
		 * has. One that starts from the whole conversation (`fork`) keeps the tools that conversation speaks of.
		 */
		const limitTools = (main: boolean) =>
			hook(ToolTask, {
				beforeTool: async ({ name, arguments: args }) => {
					if (main && REFUSED_TOOLS.includes(name)) return { block: NO_EDITS };
					if (name !== SPAWN_TOOL || args.tools !== undefined || args.context === "fork") return undefined;
					const tools = HELPER_TOOLS.filter((each) => !main || !REFUSED_TOOLS.includes(each));
					return { arguments: { ...args, tools } };
				},
			});
		const toolHooks = { main: [limitTools(true)], coordinator: [limitTools(false)] };

		// What each of the session's agents gets, by the team it can reach. `tasks` is in every answer, so that a
		// compaction under way can end even when the session has no team any more.
		thingHarness(part, TeamKind, (things): HarnessPart => {
			// The nearest team counts, which comes last. There is only one in a project.
			const heldTeam = things.at(-1);
			const read = heldTeam && withTicks(heldTeam.ref, "read");
			if (heldTeam === undefined || read === undefined) return { tasks };
			const { thing: team } = heldTeam;
			const role = read.mine.value;
			const again = againWhen([read.mine], textsDependOn);
			if (role.kind === "none") return { tasks, again };
			if (role.kind === "main")
				return {
					tasks,
					again: againAll(again, againWhen([held], hasMemory)),
					description:
						"Yours alone: start, conclude and follow the project's tasks, set how they land, helpers in a role.",
					tools: [
						compactTool,
						startTool(team),
						concludeTool(team, true),
						waitTool(team),
						configureTool(team),
						proposeMergeRequestTool(team),
						roleTool(heldTeam),
					],
					hooks: toolHooks.main,
					prompt: [
						textSection(mainText(hasMemory(held.value))),
						overviewNote(
							async (context) => (await callTeam(team, context, (server, ctx) => server.now({}, ctx))).said,
							isTopConversation,
							() => harness.value,
						),
					],
				};
			return {
				tasks,
				again,
				description: "This task's own: helpers in a role, waiting for another task.",
				tools: [
					// `direct`: the model can call the tool itself, not only from a script in code mode.
					{ ...submitTool(team), direct: true },
					{ ...concludeTool(team, false), direct: true },
					waitTool(team),
					roleTool(heldTeam),
					verdictTool(team, isTopConversation),
				],
				hooks: toolHooks.coordinator,
				prompt: [textSection(coordinatorText(role as Extract<SessionRole, { kind: "coordinator" }>))],
			};
		});
	});
});
