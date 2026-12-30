// What the naming reads of a conversation: as little as it can, since it reads it after every run.

import type { Context } from "@earendil-works/pi-roam/v1";
import { inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord, RunEndApi } from "@earendil-works/pi-roam/v1/worker";

/** A conversation's committed entries, a page at a time. */
type Entries = Pick<RunEndApi, "entries">;

/** Entries read per page: the first message and the last answer stand at the very ends. */
const PAGE = 20;

/** The said text of the first input (as the sessions plugin reads it), reading no further than it; `""` without one. */
export async function firstSaid(api: Entries, context: Context): Promise<string> {
	let cursor: Parameters<RunEndApi["entries"]>[2];
	do {
		const page = await api.entries({ order: "ascending" }, PAGE, cursor, context);
		const input = page.items.find((entry) => inputAuthor(entry) !== undefined);
		if (input !== undefined) return saidOf(input);
		cursor = page.next;
	} while (cursor !== undefined);
	return "";
}

/** The newest answer's text among the newest entries; `""` without one there. */
export async function lastAnswer(api: Entries, context: Context): Promise<string> {
	const page = await api.entries({ order: "descending" }, PAGE, undefined, context);
	for (const entry of page.items)
		for (const message of entry.model?.toReversed() ?? []) {
			if (message.role !== "assistant") continue;
			const text = message.content
				.filter((block) => block.type === "text")
				.map((block) => block.text)
				.join("\n");
			if (text.trim() !== "") return text;
		}
	return "";
}

/** Input entry `entry`'s said text: its user message's said block. */
function saidOf(entry: EntryRecord): string {
	const content = entry.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return "";
	return saidParts<{ readonly type: string; readonly text?: string }>(content, entry)[0]?.text ?? "";
}
