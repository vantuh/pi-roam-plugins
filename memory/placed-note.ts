// A note to an agent at the start of a run, about what is new since it was last told. After `note.ts` of Ultimate's core
// (MIT, https://github.com/HazAT/ultimate). `../team` tells its Main this way how the project stands.
// Why not in the instructions: when these change, many providers read the whole conversation again, which takes time
// and money. So the note goes in front of the message the run starts with. The model hasn't read that yet, and
// everything before it stays as it is.

import type { Context, JsonValue } from "@earendil-works/pi-roam/v1";
import {
	AssistantEntry,
	type ContextView,
	type Conversation,
	type DocumentReader,
	type Entry,
	type EntryId,
	LiveDoc,
	type Message,
	type TypedEntryDraft,
} from "@earendil-works/pi-roam/v1/worker";

/** A message the model hasn't read, with the notes of others that stand in front of it by now. */
type UnreadInput = { readonly id: EntryId; readonly messages: readonly Message[] };

/**
 * The message that the present run starts with, but only while the model hasn't read it: nothing in the run is answered
 * yet, and it has no note of the kind `Kind`.
 */
export async function unreadInput<T extends JsonValue>(
	Kind: Entry<T>,
	{ id }: Conversation,
	{ entries, contributions }: ContextView,
	read: DocumentReader,
	context: Context,
): Promise<UnreadInput | undefined> {
	const first = (await read.snapshot(LiveDoc, id, context))?.run?.first;
	if (first === undefined) return undefined;
	const run = entries.filter((entry) => entry.id >= first && entry.head === undefined);
	if (run.some((entry) => AssistantEntry.is(entry) || Kind.is(entry))) return undefined;
	const input = run.find(({ model }) => model?.[0]?.role === "user");
	return input && { id: input.id, messages: contributions[entries.indexOf(input)]! };
}

/** Puts a note in front of `input`: `text` for the model, `data` for the next note to know what was told. */
export async function placeNote<T extends JsonValue>(
	Kind: Entry<T>,
	{ id, messages }: UnreadInput,
	data: T,
	text: string,
	conversation: Conversation,
	context: Context,
): Promise<void> {
	const { timestamp } = messages[0]!;
	const note = { role: "user" as const, content: text, timestamp };
	const edits = [{ target: id, action: "replace" as const, messages: [note, ...messages] }];
	// `model: []` looks needless and isn't: Pi Roam sends an entry that has edits but no `model` to the page as `model:
	// undefined`, which breaks the chat there.
	// The cast: with `T` open, TypeScript can't know that an entry of this kind has data at all.
	const entry = { data, model: [], edits } as unknown as TypedEntryDraft<T>;
	await conversation.commit((tx) => tx.appendEntry<T>(Kind, conversation.id, entry), context);
}
