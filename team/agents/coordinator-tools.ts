// The tools only a coordinator's session has: `submit` for the coordinator itself, `verdict` for the reviewer it starts.

import { arr, described, forbidden, obj, opt, str } from "@earendil-works/pi-roam/v1";
import type { ConversationId } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { Finding, type TeamId } from "../contract.ts";
import { tool } from "./prompts.ts";
import { VERDICT } from "./roles.ts";
import { SAID, said, work } from "./shared-tools.ts";

export function submit(team: TeamId) {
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
export function verdict(team: TeamId, isTop: (id: ConversationId) => boolean) {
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
