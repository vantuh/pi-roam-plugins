// What Main is told at the start of a run, when it is new: how the project stands, as a note in front of the message
// (`../../memory/placed-note.ts` says why there).

import { reportError } from "@earendil-works/pi-roam/v1";
import type { ConversationId, PromptSection } from "@earendil-works/pi-roam/v1/worker";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { placeNote, unreadInput } from "../../memory/placed-note.ts";
import { type Note, NoteEntry } from "../contract.ts";

/** A part of the instructions without any text: Pi Roam asks for it before each request, and that places the note. */
export const overviewNote = (
	readOverview: (context: Parameters<PromptSection["render"]>[1]) => Promise<string>,
	isTopConversation: (id: ConversationId) => boolean,
	harness: () => OpenHarness | undefined,
): PromptSection => ({
	key: "team_now",
	render: async ({ conversationId, read }, context) => {
		if (!isTopConversation(conversationId)) return undefined;
		const conversation = await harness()?.durable.conversation(conversationId, context);
		if (conversation === undefined) return undefined;
		const view = await conversation.context(context);
		const input = await unreadInput(NoteEntry, conversation, view, read, context);
		if (input === undefined) return undefined;
		const now = await readOverview(context).catch((error) => {
			context.abortSignal?.throwIfAborted();
			// Without the overview the run goes on all the same.
			reportError("team: how things stand; not told in this run", error, context);
			return "";
		});
		const told = view.entries.filter((entry) => NoteEntry.is(entry)).map((entry) => (entry.data as Note).now);
		if (now !== "" && now !== told.findLast((each) => each !== "")) {
			const note = { now, changed: [], gone: [] };
			await placeNote(NoteEntry, input, note, `<now>\n${now}\n</now>`, conversation, context);
		}
		return undefined;
	},
});
