// The naming on a session's worker, adapted from pi-durable-agent's `auto-session-name`: when a run of the main
// conversation ends while the session still has the name its first message gave it (Pi Roam's "no name yet"), the
// run's own model is asked for a title and the server renames the session to it (`Namer`, compare-and-set). A name set
// by hand, or one this plugin set, differs from the first message's, so it is never replaced: naming happens once. A
// failed call changes nothing, and the next run's end tries again. Nothing is durable: a worker stopping mid-request
// names nothing, and the next run's end tries again.

import { randomUUID } from "node:crypto";
import { type Context, contribute, defineFacet, reportError, type SessionId } from "@earendil-works/pi-roam/v1";
import { conversationId, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import {
	type Api,
	chord,
	defineExtension,
	type EntryRecord,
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
import { Namer } from "./own.ts";
import { autoNamePlugin } from "./plugin.ts";
import { buildTitleTranscript, firstMessageName, parseGeneratedSessionTitle, type Turn } from "./title.ts";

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

/** Entries read per page of the conversation. */
const PAGE = 100;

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
	const current = await chord(async (ctx) => (await ctx.get(Namer, { session })).name({}, ctx), context);
	const { first, turns } = await readConversation(api, context);
	const expected = firstMessageName(first ?? "");
	// Named by hand or already by us, or the first message's name hasn't landed yet: nothing to do now.
	if (expected === "" || current !== expected) return;
	// The conversation's agent's model, as the harness asks `Models` for it: under its model provider's id (an
	// answer's `provider` is pi-ai's provider, such as `anthropic`, which `Models` doesn't know).
	const ref = (await (await harness?.durable.conversation(api.conversationId, context))?.agent(context))?.model;
	if (ref === undefined) throw new Error("the conversation has no model");
	const model = models.getModel(ref.provider, ref.modelId);
	if (model === undefined) throw new Error(`no model ${ref.provider}/${ref.modelId} in the session's models`);
	const transcript = buildTitleTranscript(turns);
	if (transcript.trim() === "") return;
	const title = await generateTitle(models, model, transcript);
	await chord(async (ctx) => (await ctx.get(Namer, { session })).rename({ from: expected, to: title }, ctx), context);
}

/** The conversation's turns oldest first, and its first input's said text. */
async function readConversation(
	api: RunEndApi,
	context: Context,
): Promise<{ first: string | undefined; turns: Turn[] }> {
	let first: string | undefined;
	const turns: Turn[] = [];
	let cursor: Parameters<RunEndApi["entries"]>[2];
	do {
		const page = await api.entries({ order: "ascending" }, PAGE, cursor, context);
		for (const entry of page.items) {
			if (inputAuthor(entry) !== undefined) {
				const said = saidOf(entry);
				first ??= said;
				turns.push({ role: "user", text: said });
				continue;
			}
			for (const message of entry.model ?? []) {
				if (message.role !== "assistant") continue;
				const text = message.content
					.filter((block) => block.type === "text")
					.map((block) => block.text)
					.join("\n");
				turns.push({ role: "assistant", text });
			}
		}
		cursor = page.next;
	} while (cursor !== undefined);
	return { first, turns };
}

/** Input entry `entry`'s said text: its user message's said block (as the sessions plugin reads it). */
function saidOf(entry: EntryRecord): string {
	const content = entry.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return "";
	return saidParts<{ readonly type: string; readonly text?: string }>(content, entry)[0]?.text ?? "";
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
	return parseGeneratedSessionTitle(text);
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
