// The project memory in an agent's instructions: one line per memory. The section stays as the model first read it, and what
// changed since goes into the conversation as a note (`note.ts`), which is placed from here.

import { withTicks } from "@earendil-works/pi-roam/v1";
import { type ConversationId, chord, type PromptSection, SystemEntry } from "@earendil-works/pi-roam/v1/worker";
import { getThingWith, type OpenHarness, shownText } from "@earendil-works/pi-roam/v1/worker/harness";
import { TeamKind } from "../contract.ts";
import { indexLine } from "../memory-text.ts";
import { indexIn, placeNote } from "./note.ts";
import { MEMORY_INTRO } from "./prompts.ts";
import type { Held } from "./shared-tools.ts";

const MEMORY_KEY = "project_memory";

/** The memory's index, which stays as the model has it until its context is made anew: changes come as notes. */
export const memorySection = (
	held: Held,
	withNow: boolean,
	isTop: (id: ConversationId) => boolean,
	harness: () => OpenHarness | undefined,
): PromptSection => ({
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
		const conversation = await harness()?.durable.conversation(conversationId, context);
		if (conversation === undefined) return had ?? current;
		const view = await conversation.context(context);
		const anew =
			view.head !== undefined && !view.entries.some((entry) => SystemEntry.is(entry) && entry.id > view.head!.id);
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
