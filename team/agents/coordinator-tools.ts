// The tools that only a coordinator's session has: `submit` for the coordinator itself, and `verdict` for the reviewer
// it starts. The descriptions are for the model. Both only pass the call on to the server (`callTeam`). The model can
// call both itself and not only from a script (`direct`); `submit` gets that in `worker.ts`.

import { arr, described, forbidden, obj, opt, str } from "@earendil-works/pi-roam/v1";
import type { ConversationId } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { Finding, type TeamId } from "../contract.ts";
import { toolName } from "./prompts.ts";
import { VERDICT_TOOL } from "./roles.ts";
import { callTeam, TEXT_ANSWER, textAnswer } from "./shared-tools.ts";

export function submitTool(team: TeamId) {
	return defineTool({
		name: toolName("submit"),
		// `scope: "main"`: only for the session's own conversation, not for its subagents. This is Pi Roam's word and has
		// nothing to do with the agent Main.
		scope: "main",
		description:
			"Hands this task's committed work to the lander: it becomes one commit on the target, the checks run on it, and then " +
			"the person is asked. While they are, a new submission replaces the question. Refused while something isn't " +
			"committed, or code isn't reviewed as it is now.",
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
		structuredOutputSchema: TEXT_ANSWER,
		execute: async (args, _api, context) =>
			textAnswer(await callTeam(team, context, (server, ctx) => server.submit(args, ctx))),
	});
}

/**
 * The reviewer is a subagent in the coordinator's session, and the server only sees which session calls. So the worker
 * makes sure here that the coordinator doesn't approve its own work.
 */
export function verdictTool(team: TeamId, isTopConversation: (id: ConversationId) => boolean) {
	return defineTool({
		name: VERDICT_TOOL,
		direct: true,
		description:
			"For a reviewer alone: records its verdict on this task's code up to `commit`. `findings`: all that are open, empty when there are none.",
		parameters: obj({
			commit: described(str({ min: 4, max: 64 }), "The last commit you read"),
			findings: arr(Finding, { max: 100 }),
		}),
		structuredOutputSchema: TEXT_ANSWER,
		execute: async (args, { conversationId }, context) => {
			if (isTopConversation(conversationId))
				throw forbidden("team: a reviewer records its verdict, never the coordinator itself");
			return textAnswer(await callTeam(team, context, (server, ctx) => server.verdict(args, ctx)));
		},
	});
}
