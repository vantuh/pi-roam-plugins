// The naming on a session's worker, adapted from pi-durable-agent's `auto-session-name`: when a run of the main
// conversation ends while the session still has the name its first message gave it (Pi Roam's "no name yet"), the
// run's own model is asked for a title and the session renamed to it, as its agents, if it still has that name. A name
// set by hand, or one this plugin set, differs from the first message's, so it is never replaced: naming happens once.
// A failed call changes nothing, and the next run's end tries again. Nothing is durable: a worker stopping mid-request
// names nothing, and the next run's end tries again.

import { randomUUID } from "node:crypto";
import {
	type Context,
	contribute,
	defineFacet,
	reportError,
	type SessionId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	type Api,
	chord,
	defineExtension,
	GenerationTask,
	getSupportedThinkingLevels,
	hook,
	type Model,
	type Models,
	type RunEndApi,
	type ThinkingLevel,
	WorkerBusy,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import {
	HarnessPlugins,
	type OpenHarness,
	SessionHarness,
	SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { firstSaid, lastAnswer } from "./conversation.ts";
import { autoNamePlugin } from "./plugin.ts";
import { firstMessageName, titleFrom, titleTranscript } from "./title.ts";

const TITLE_TIMEOUT_MS = 90_000;
/** A reasoning model shares this budget between thinking and the title. */
const TITLE_MAX_TOKENS = 512;

const TITLE_SYSTEM_PROMPT = "You name chat sessions from a transcript. Reply with the title only.";

const TITLE_PROMPT = `Create a concise title for this session based on the conversation above.

Requirements:
- Match the primary language used by the user.
- Describe the user's concrete goal or the outcome, not the act of chatting.
- Use 4-12 words for space-separated languages, or 8-24 characters for CJK text when practical.
- Do not call any tools.
- Return only the title as plain text, with no quotes, label, markdown, or explanation.`;

export default defineFacet((host) => {
	contribute(host, autoNamePlugin.id("worker"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const settings = self.registry(SessionSettings);
		const harness = self.registry(SessionHarness);
		// A naming under way keeps the worker alive.
		const busy = self.writable(0);
		self.contribute(WorkerBusy, busy);
		let naming = false;
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: autoNamePlugin.id("names"),
				hooks: [
					hook(GenerationTask, {
						onRunEnd: (_end, api, context) => {
							const now = settings.value;
							if (naming || now?.known !== true || api.conversationId !== conversationId(now.main)) return;
							naming = true;
							busy.set(busy.value + 1);
							// Read now: `models` is the harness's at this access.
							const models = api.models;
							void autoName(session, api, harness.value, models, context)
								.catch((error: unknown) => {
									// An unnamed session is better than a misleading name; a cancellation is no failure.
									if (context.abortSignal?.aborted !== true)
										reportError(`auto-session-name: naming session ${session}`, error, context);
								})
								.finally(() => {
									naming = false;
									try {
										busy.set(busy.value - 1);
									} catch {
										// The object ended (a reload, the worker's stop): its count went with it.
									}
								});
						},
					}),
				],
			}),
		]);
	});
});

/** Names `session` from the conversation `api` reads, if it still has its first message's name (the file's head). */
async function autoName(
	session: SessionId,
	api: RunEndApi,
	harness: OpenHarness | undefined,
	models: Models,
	context: Context,
): Promise<void> {
	const said = await firstSaid(api, context);
	const standIn = firstMessageName(said);
	// Named by hand or already by us, or the first message's name hasn't landed yet: nothing to do now.
	if (standIn === "" || !(await whileNamed(session, standIn, undefined, context))) return;
	// The conversation's agent's model, as the harness asks `Models` for it: under its model provider's id (an
	// answer's `provider` is pi-ai's provider, such as `anthropic`, which `Models` doesn't know).
	const ref = (await (await harness?.durable.conversation(api.conversationId, context))?.agent(context))?.model;
	if (ref === undefined) throw new Error("the conversation has no model");
	const model = models.getModel(ref.provider, ref.modelId);
	if (model === undefined) throw new Error(`no model ${ref.provider}/${ref.modelId} in the session's models`);
	const title = await generateTitle(models, model, titleTranscript(said, await lastAnswer(api, context)));
	await whileNamed(session, standIn, title, context);
}

/**
 * Whether `session` is still named `name` and its agents may rename it, as Pi Roam's `rename` tool does; renamed to
 * `to` then, if given.
 */
function whileNamed(session: SessionId, name: string, to: string | undefined, context: Context): Promise<boolean> {
	return chord(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace: session });
		const rename = withTicks(place, "rename");
		if (rename === undefined || place.info.value.name !== name) return false;
		if (to !== undefined) await rename.setName({ name: to }, ctx);
		return true;
	}, context);
}

/** Asks `model` for a title of `transcript`, or throws: there is no fallback name. */
async function generateTitle(models: Models, model: Model<Api>, transcript: string): Promise<string> {
	const reasoning = titleThinkingLevel(model);
	const signal = AbortSignal.timeout(TITLE_TIMEOUT_MS);
	const answer = await models.completeSimple(
		model,
		{
			systemPrompt: TITLE_SYSTEM_PROMPT,
			messages: [
				{
					role: "user",
					content: [{ type: "text", text: `${transcript}\n\n${TITLE_PROMPT}` }],
					timestamp: Date.now(),
				},
			],
		},
		{
			maxTokens: TITLE_MAX_TOKENS,
			// Too small and too unique to reuse the session's prefix or to write a cache nobody reads.
			cacheRetention: "none",
			sessionId: randomUUID(),
			signal,
			...(reasoning === undefined ? {} : { reasoning }),
		},
	);
	if (answer.stopReason === "error") throw new Error(answer.errorMessage ?? "The title model request failed");
	if (answer.stopReason === "aborted") throw new Error("Session title generation timed out");
	const text = answer.content
		.filter((block) => block.type === "text")
		.map((block) => block.text)
		.join("\n")
		.trim();
	if (text === "") throw new Error("The model did not return a session title");
	return titleFrom(text);
}

/**
 * The cheapest thinking level `model` supports (`undefined`: none, thinking off). Gemini's SDK emits an unsupported
 * "minimal" when thinking is off, so Gemini takes the next supported level instead.
 */
function titleThinkingLevel(model: Model<Api>): ThinkingLevel | undefined {
	if (!model.reasoning) return undefined;
	// Listed in ascending cost order.
	const supported = getSupportedThinkingLevels(model);
	const rejectsMinimal = model.api === "google-generative-ai" || /gemini/i.test(model.id);
	const usable = rejectsMinimal ? supported.filter((level) => level !== "off" && level !== "minimal") : supported;
	const level = usable[0] ?? supported[0];
	return level === undefined || level === "off" ? undefined : level;
}
