// The project's memory in an agent's instructions: one line for each memory (the index). This part stays as the model
// has first read it, as changed instructions would have it read the whole conversation again. What has changed since
// goes into the conversation as a note (`note.ts`), which is placed from here.

import { withTicks } from "@earendil-works/pi-roam/v1";
import { type ConversationId, chord, type PromptSection, SystemEntry } from "@earendil-works/pi-roam/v1/worker";
import { getThingWith, type OpenHarness, shownText } from "@earendil-works/pi-roam/v1/worker/harness";
import { TeamKind } from "../contract.ts";
import { indexLine } from "../memory-text.ts";
import { indexFrom, placeNote } from "./note.ts";
import { MEMORY_INTRO } from "./prompts.ts";
import type { HeldTeam } from "./shared-tools.ts";

const MEMORY_KEY = "project_memory";

/**
 * The part of the instructions with the index. With `withOverview` (for Main), the note also says how the project
 * stands.
 */
export const memorySection = (
	held: HeldTeam,
	withOverview: boolean,
	isTopConversation: (id: ConversationId) => boolean,
	harness: () => OpenHarness | undefined,
): PromptSection => ({
	key: MEMORY_KEY,
	render: async ({ conversationId, read, shown }, context) => {
		if (!isTopConversation(conversationId)) return undefined;
		const shownBefore = shownText(shown, MEMORY_KEY);
		const memories = withTicks(held.ref, "read")?.memory.value;
		if (memories === undefined) return shownBefore;
		const current = [
			MEMORY_INTRO,
			...(memories.length === 0 ? ["(nothing yet)"] : memories.map((each) => `- ${indexLine(each)}`)),
		].join("\n");
		const conversation = await harness()?.durable.conversation(conversationId, context);
		if (conversation === undefined) return shownBefore ?? current;
		const view = await conversation.context(context);
		// After a compaction the conversation begins anew (at `head`). Until the instructions have been written there once
		// more, the model has to read everything again anyway: then the index can be the current one.
		const contextIsNew =
			view.head !== undefined && !view.entries.some((entry) => SystemEntry.is(entry) && entry.id > view.head!.id);
		const text = shownBefore === undefined || contextIsNew ? current : shownBefore;
		const readOverview = () =>
			chord(async (ctx) => (await getThingWith(TeamKind, held.thing, "work", ctx)).now({}, ctx), context).then(
				({ said }) => said,
			);
		const knowledge = {
			sectionIndex: indexFrom(text),
			currentIndex: indexFrom(current),
			...(withOverview && { readOverview }),
		};
		await placeNote(conversation, view, knowledge, read, context);
		return text;
	},
});
