// The tool with which Main shortens (compacts) its own conversation. After `compact.ts` of Ultimate's core (MIT,
// https://github.com/HazAT/ultimate).
// Pi Roam makes a summary of the older messages while the conversation stays as it is, and puts it in their place
// between two runs. Main's run ends when it calls the tool, so something has to wake it afterwards: that is `WakeMain`,
// a task in Pi Roam's sense. It is stored with the session, and so goes on waiting after a restart.

import { described, forbidden, invalid, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	type CompactionResult,
	CompactionTask,
	defineTask,
	LiveDoc,
	type TaskId,
	type TaskRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { defineTool, type OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { teamPlugin } from "../plugin.ts";
import { AFTER_COMPACTION, NOT_COMPACTED, toolName } from "./prompts.ts";

type Input = { compaction: TaskId<CompactionResult> };
type Phase = { phase: "wait" } | { phase: "back" };

/** Makes the two parts: the tool `compact`, and the task that waits for the summary and then wakes Main. */
export function makeCompaction(
	harness: () => OpenHarness | undefined,
	isTopConversation: (conversation: string) => boolean,
) {
	const finish = (runtime: TaskRuntime<Input, Phase, null, object>, context: Parameters<typeof runtime.commit>[1]) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);

	const WakeMain = defineTask<Input, Phase, null>({
		name: teamPlugin.id("back"),
		version: 1,
		initial: () => ({ phase: "wait" }),
		phases: {
			wait: ({ input }, runtime, context) =>
				runtime.commit(
					() => ({
						status: "waiting",
						checkpoint: { phase: "back" },
						on: [input.compaction],
						policy: "allSettled",
					}),
					context,
				),
			back: async ({ input }, runtime, context) => {
				const [outcome] = await runtime.outcomes([input.compaction], context);
				// Somebody stopped it, so they know, and nothing needs saying.
				if (outcome?.status === "aborted") return finish(runtime, context);
				const open = harness();
				if (open === undefined) throw new Error("team: the harness is closed");
				const { submissionId } = outcome?.status === "completed" ? outcome.result : {};
				// The summary is only put in place between two runs. A message sent before that would be read without it,
				// so this waits until it is in place.
				if (submissionId !== undefined) await (await open.durable.submission(submissionId, context))?.wait(context);
				const failed = outcome?.status === "failed" || outcome?.status === "faulted" ? outcome.error.message : "";
				await open.submit(
					conversationKey(runtime.conversationId),
					{
						text: submissionId === undefined ? NOT_COMPACTED(failed) : AFTER_COMPACTION,
						requestId: `${teamPlugin.name}:back:${input.compaction}`,
						author: { kind: "plugin", plugin: teamPlugin.name, name: "Team" },
					},
					context,
				);
				return finish(runtime, context);
			},
		},
		abort: (_task, runtime, context) =>
			runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
	});

	const compactTool = defineTool({
		name: toolName("compact"),
		direct: true,
		scope: "main",
		// Not from a script, as a script can't end the run.
		callers: ["model"],
		description:
			"Compacts your own conversation: older messages become a summary, the newest stay as they are, and all of it can still be " +
			"searched. Finish what you are doing first: the run ends after this step, and a message wakes you once it is done. `keep`: " +
			"what the summary must not lose, such as the decisions of this conversation, what is open, and what you do next.",
		parameters: obj({ keep: opt(described(str({ min: 1, max: 20_000 }), "In your own words, for yourself.")) }),
		execute: async ({ keep }, api, context) => {
			const { conversationId } = api;
			if (!isTopConversation(conversationKey(conversationId)))
				throw forbidden("team: only Main's own conversation is compacted this way");
			await api.commit(async (tx) => {
				const liveDoc = await tx.doc(LiveDoc, conversationId);
				if (liveDoc.compactions?.some(({ trigger }) => trigger === "manual"))
					throw invalid("args", "team: a compaction is under way already");
				const ownership = { kind: "conversation" } as const;
				// The same as `Conversation.compact` of Durable (Pi Roam's library for conversations), which can't be used
				// inside a commit. Here both tasks are stored together, so that there is never a summary that wakes nobody.
				const compaction = await tx.createTask(
					CompactionTask,
					{ reason: "manual" as const, ...(keep === undefined ? {} : { instructions: keep }) },
					{ ownership, conversationId, background: false },
				);
				liveDoc.compactions = [
					...(liveDoc.compactions ?? []),
					{ taskId: compaction, trigger: "manual", blocking: false, attempt: 1 },
				];
				await tx.createTask(WakeMain, { compaction }, { ownership, conversationId, background: true });
			}, context);
			return {
				output: [
					{ type: "text", text: "It is being compacted. Your run ends here; you are woken once it is done." },
				],
				control: { terminate: true },
			};
		},
	});
	return { compact: compactTool, tasks: [WakeMain] };
}
