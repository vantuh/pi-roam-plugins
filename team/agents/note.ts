// The note an agent gets at the start of a run, about what is new since it was last told: changes of the memory and,
// for Main, how the project stands. After `note.ts` of Ultimate's core (MIT, https://github.com/HazAT/ultimate).
// Why not in the instructions: when these change, many providers read the whole conversation again, which takes time
// and money. So the note goes in front of the message the run starts with. The model hasn't read that yet, and
// everything before it stays as it is.

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import {
	AssistantEntry,
	type ContextView,
	type Conversation,
	type DocumentReader,
	type EntryRecord,
	LiveDoc,
} from "@earendil-works/pi-roam/v1/worker";
import { type Note, NoteEntry } from "../contract.ts";

/** The memory's lines, by slug. */
type MemoryIndex = ReadonlyMap<string, string>;

/** The memory's lines in a text of the instructions or of a note: those written by `indexLine`. */
export function indexFrom(text: string): Map<string, string> {
	const lines = new Map<string, string>();
	for (const line of text.split("\n")) {
		const [, slug] = /^- ([a-z0-9-]+) \[/.exec(line) ?? [];
		if (slug !== undefined) lines.set(slug, line.slice(2));
	}
	return lines;
}

/**
 * What the model knows by now: the index in its instructions, with the changes from all notes since, and the overview
 * it was told last.
 */
function knownToModel(
	view: ContextView,
	index: MemoryIndex,
): { readonly index: Map<string, string>; readonly now: string } {
	const known = new Map(index);
	let now = "";
	for (const entry of view.entries) {
		if (!NoteEntry.is(entry)) continue;
		const note = entry.data as Note;
		for (const [slug, line] of indexFrom(note.changed.map((each) => `- ${each}`).join("\n"))) known.set(slug, line);
		for (const slug of note.gone) known.delete(slug);
		now = note.now || now;
	}
	return { index: known, now };
}

/**
 * The message that the present run starts with, but only while the model hasn't read it: nothing in the run is answered
 * yet, and it has no note.
 */
async function unreadInput(
	{ entries }: ContextView,
	{ id }: Conversation,
	read: DocumentReader,
	context: Context,
): Promise<EntryRecord | undefined> {
	const first = (await read.snapshot(LiveDoc, id, context))?.run?.first;
	if (first === undefined) return undefined;
	const run = entries.filter((entry) => entry.id >= first && entry.head === undefined);
	if (run.some((entry) => AssistantEntry.is(entry) || NoteEntry.is(entry))) return undefined;
	return run.find(({ model }) => model?.[0]?.role === "user");
}

/**
 * Places a note in the conversation when a run starts and something is new. `sectionIndex` is the memory as the
 * instructions have it, `currentIndex` as it is now, and `readOverview` reads how the project stands.
 */
export async function placeNote(
	conversation: Conversation,
	view: ContextView,
	{
		sectionIndex,
		currentIndex,
		readOverview,
	}: {
		readonly sectionIndex: MemoryIndex;
		readonly currentIndex: MemoryIndex;
		readonly readOverview?: () => Promise<string>;
	},
	read: DocumentReader,
	context: Context,
): Promise<void> {
	const input = await unreadInput(view, conversation, read, context);
	if (input?.model === undefined) return;
	const modelKnows = knownToModel(view, sectionIndex);
	const overview = await readOverview?.().catch((error) => {
		context.abortSignal?.throwIfAborted();
		// Without the overview the run goes on all the same.
		reportError("team: how things stand; not told in this run", error, context);
		return undefined;
	});
	const note: Note = {
		now: overview === undefined || overview === modelKnows.now ? "" : overview,
		changed: [...currentIndex].filter(([slug, line]) => modelKnows.index.get(slug) !== line).map(([, line]) => line),
		gone: [...modelKnows.index.keys()].filter((slug) => !currentIndex.has(slug)),
	};
	if (note.now === "" && note.changed.length === 0 && note.gone.length === 0) return;
	const { timestamp } = input.model[0]!;
	const noteMessage = { role: "user" as const, content: noteText(note), timestamp };
	const messages = [noteMessage, ...input.model];
	const edits = [{ target: input.id, action: "replace" as const, messages }];
	// `model: []` looks needless and isn't: Pi Roam sends an entry that has edits but no `model` to the page as `model:
	// undefined`, which breaks the chat there.
	await conversation.commit(
		(tx) => tx.appendEntry(NoteEntry, conversation.id, { data: note, model: [], edits }),
		context,
	);
}

/** The note as the model reads it. It is English, as everything agents read, and never translated. */
function noteText({ now, changed, gone }: Note): string {
	const memory = [
		...changed.map((line) => `- ${line}`),
		...(gone.length === 0 ? [] : [`Deleted: ${gone.join(", ")}`]),
	].join("\n");
	return [
		...(now === "" ? [] : [`<now>\n${now}\n</now>`]),
		...(memory === "" ? [] : [`<project_memory_changes>\n${memory}\n</project_memory_changes>`]),
	].join("\n");
}
