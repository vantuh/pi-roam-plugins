// The memory in an agent's instructions: one line for each note (the index). This part stays as the model has first read
// it, as changed instructions would have it read the whole conversation again. What has changed since goes into the
// conversation as a note (`placed-note.ts`), which is placed from here.

import { plugin } from "@earendil-works/pi-roam/v1";
import {
	type ContextView,
	type ConversationId,
	type PromptSection,
	SystemEntry,
} from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, shownText } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Changes, ChangesEntry, type Keeper, type NoteLine } from "./contract.ts";
import { indexFrom, indexLine } from "./note-text.ts";
import { placeNote, unreadInput } from "./placed-note.ts";
import { READ_TOOL, REMEMBER_TOOL } from "./tools.ts";

/** `../team` had the memory in its instructions under this name: in its sessions the new index takes that one's place. */
const KEY = "project_memory";
/** It also told of changes, in its own notes. Those are in the conversations of that time for good. */
const TeamNoteEntry = plugin("vantuh.team").entry<Changes>("note");

const WRITING =
	`What goes in, \`${REMEMBER_TOOL}\` says. Call it in the turn you learn it, with who said it, and ask yourself what else ` +
	"it covers. When one stops being true, or moved into a file, update or delete it. Every new session of this project " +
	"starts from this list, so write it for a new colleague. No secrets, ever.";

/** What stands above the lines. It is constant for a session, unless somebody else keeps the memory from then on. */
export const introFor = (keeper: Keeper | null, writes: boolean) =>
	`What this project's ${keeper === null ? "agents" : keeper.name} wrote down, one line per memory. What changed since ` +
	"comes in <project_memory_changes>, whose newest line counts. " +
	(writes ? `${WRITING}\n` : "") +
	`Read one in full with \`${READ_TOOL}\` before you rely on it:`;

/** The part of the instructions with the index, for the session's own conversation. */
export const memorySection = (
	intro: string,
	notes: () => readonly NoteLine[] | undefined,
	isTopConversation: (id: ConversationId) => boolean,
	harness: () => OpenHarness | undefined,
): PromptSection => ({
	key: KEY,
	render: async ({ conversationId, read, shown }, context) => {
		if (!isTopConversation(conversationId)) return undefined;
		const shownBefore = shownText(shown, KEY);
		const now = notes();
		if (now === undefined) return shownBefore;
		const lines = now.length === 0 ? ["(nothing yet)"] : now.map((each) => `- ${indexLine(each)}`);
		const current = [intro, ...lines].join("\n");
		const conversation = await harness()?.durable.conversation(conversationId, context);
		if (conversation === undefined) return shownBefore ?? current;
		const view = await conversation.context(context);
		const stays = shownBefore?.startsWith(`${intro}\n`) === true && !beginsAnew(view);
		const text = stays ? shownBefore : current;
		const input = await unreadInput(ChangesEntry, conversation, view, read, context);
		const changes = untold(view, text, current);
		if (input !== undefined && (changes.changed.length > 0 || changes.gone.length > 0))
			await placeNote(ChangesEntry, input, changes, changesText(changes), conversation, context);
		return text;
	},
});

/**
 * After a compaction the conversation begins anew (at `head`). Until the instructions have been written there once more,
 * the model has to read everything again anyway: then the index can be the current one.
 */
const beginsAnew = ({ head, entries }: ContextView) =>
	head !== undefined && !entries.some((entry) => SystemEntry.is(entry) && entry.id > head.id);

/**
 * What the model has to be told for it to know the memory as it is (`current`), while its instructions have `text`. Every
 * change it was told of and still sees counts more for it than those, also one from before they were written: a compaction
 * keeps the newest messages behind them.
 */
export function untold({ entries }: Pick<ContextView, "entries">, text: string, current: string): Changes {
	const known = indexFrom(text);
	const now = indexFrom(current);
	for (const entry of entries) {
		if (!ChangesEntry.is(entry) && !TeamNoteEntry.is(entry)) continue;
		const { changed, gone } = entry.data as Changes;
		for (const [slug, line] of indexFrom(changed.map((each) => `- ${each}`).join("\n"))) known.set(slug, line);
		for (const slug of gone) known.delete(slug);
	}
	return {
		changed: [...now].filter(([slug, line]) => known.get(slug) !== line).map(([, line]) => line),
		gone: [...known.keys()].filter((slug) => !now.has(slug)),
	};
}

/** The changes as the model reads them. English, as everything agents read, and never translated. */
const changesText = ({ changed, gone }: Changes): string =>
	[
		"<project_memory_changes>",
		...changed.map((line) => `- ${line}`),
		...(gone.length === 0 ? [] : [`Deleted: ${gone.join(", ")}`]),
		"</project_memory_changes>",
	].join("\n");
