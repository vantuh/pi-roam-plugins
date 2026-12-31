// Which pictures an agent looked at on the way to an answer, from what the page holds of the conversation: the newest
// entries come with its view, older ones are asked for a page at a time once somebody looks at an answer that needs them.

import type { EntryId } from "@earendil-works/pi-durable";
import type { EntriesPage, EntriesQuery, ImageReference } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AssistantMessage,
	ConversationTranscript,
	type ConversationView,
	type EntryRecord,
	type TranscriptItem,
} from "@earendil-works/pi-roam/v1/web";

/** An answer's pictures, in the order they were seen; `before`: where the entries that are missing for the rest end. */
export type Seen = { readonly pictures: readonly ImageReference[]; readonly before?: EntryId };

/**
 * The pictures tools answered with since the turn before the answer written at `at`; nothing if that answer isn't among
 * `items`. What a person attached is in their own message, so it never counts, nor does what stands in a fork from
 * the conversation it was forked from.
 */
export function seenFor(items: readonly TranscriptItem[], at: number): Seen | undefined {
	const last = items.findLastIndex((item) => item.kind === "entry" && answeredAt(item.entry) === at);
	const answer = items[last];
	if (answer?.kind !== "entry") return undefined;
	const found: ImageReference[][] = [];
	let first = answer.entry;
	/** A message come to on the way back, by the task that wrote it, and how much was found after it. */
	let message: { readonly task: EntryRecord["byTaskId"]; readonly found: number } | undefined;
	for (let index = last - 1; index >= 0; index--) {
		const item = items[index]!;
		if (item.kind !== "entry") return { pictures: found.slice(0, message?.found).reverse().flat(), before: first.id };
		first = item.entry;
		if (first.conversationId !== answer.entry.conversationId) break;
		if (first.kind === "pi.tool-result") found.push(picturesIn(first));
		else if (first.model?.[0]?.role === "user" && !OF_THE_CONTEXT.has(first.kind)) {
			if (first.byTaskId === undefined) break;
			message ??= { task: first.byTaskId, found: found.length };
		} else if (first.kind === "pi.assistant") {
			// One that came while the agent worked is written by the task of the answer before it; any other set it to work.
			if (message !== undefined && message.task !== first.byTaskId) {
				found.length = message.found;
				break;
			}
			message = undefined;
			if (endsTurn(first)) break;
		}
	}
	return { pictures: found.reverse().flat() };
}

/** Entries that speak to the model as a person does, but only sum up or replace what was there before. */
const OF_THE_CONTEXT: ReadonlySet<string> = new Set(["pi.compaction", "pi.reset"]);

/** When `entry` was written, if it is an answer that ended its turn. */
function answeredAt(entry: EntryRecord): number | undefined {
	return entry.kind === "pi.assistant" && !callsTools(messageOf(entry)) ? messageOf(entry).timestamp : undefined;
}

/** Whether a turn ended with `entry`: not with a failure or an interruption, after which the agent tries again. */
function endsTurn(entry: EntryRecord): boolean {
	const message = messageOf(entry);
	return message.stopReason !== "error" && message.stopReason !== "aborted" && !callsTools(message);
}

const messageOf = (entry: EntryRecord) => entry.model![0] as AssistantMessage;

const callsTools = ({ content }: AssistantMessage) => content.some(({ type }) => type === "toolCall");

/** The pictures in a tool's answer: the page gets where they are, not their bytes. */
function picturesIn({ model }: EntryRecord): ImageReference[] {
	return (model ?? []).flatMap(({ content }) =>
		typeof content === "string"
			? []
			: (content as readonly { readonly type: string }[]).filter(
					(part): part is ImageReference => part.type === "image" && "ref" in part,
				),
	);
}

/** How many entries are asked for at a time: as many as Pi Roam gives. */
const PAGE = 100;

/** What the page holds of one conversation, and each answer's pictures in it. */
export class Conversation {
	readonly #transcript = new ConversationTranscript(() => Promise.reject(new Error("pages come by `complete`")));
	#items: readonly TranscriptItem[] = [];
	/** What was found, as long as the entries are the same; a whole turn never changes. */
	readonly #found = new Map<number, { readonly items: readonly TranscriptItem[]; readonly seen: Seen | undefined }>();
	readonly #listeners = new Set<() => void>();
	#begin = () => {};
	/** One page after the other, as several answers often need the same one, and none before the view came. */
	#pages: Promise<unknown> = new Promise<void>((begin) => {
		this.#begin = begin;
	});

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	merge(view: ConversationView): void {
		const { items } = this.#transcript.merge(view);
		if (items === this.#items) return;
		this.#items = items;
		this.#begin();
		for (const listener of this.#listeners) listener();
	}

	/** The answer's pictures as far as they are known; the same object until more are. */
	seen(at: number): Seen | undefined {
		const before = this.#found.get(at);
		const known = before?.seen;
		if (before?.items === this.#items || (known !== undefined && known.before === undefined)) return known;
		const now = seenFor(this.#items, at);
		const same = known?.before === now?.before && known?.pictures.length === now?.pictures.length;
		const seen = same ? known : now;
		this.#found.set(at, { items: this.#items, seen });
		return seen;
	}

	/** Asks for the entries that are missing for an answer's pictures; `entry`: the answer's own, if it isn't held yet. */
	complete(
		at: number,
		entry: EntryId | undefined,
		read: (query: EntriesQuery) => Promise<EntriesPage>,
	): Promise<void> {
		const pages = this.#pages.then(async () => {
			for (let seen = this.seen(at); ; seen = this.seen(at)) {
				const newest = seen === undefined ? entry : seen.before && ((seen.before - 1) as EntryId);
				if (newest === undefined) return;
				const { items, more } = await read({ maxEntry: newest, order: "descending", limit: PAGE });
				const entries = items as readonly EntryRecord[];
				// Where more follow, the oldest only says where the page begins, as in a view: ids have holes.
				const page = more ? { before: entries[0]?.id, entries: entries.slice(1) } : { entries };
				this.merge({ docs: {}, ...page } as unknown as ConversationView);
				if (this.seen(at) === seen) return;
			}
		});
		this.#pages = pages.catch(() => {});
		return pages;
	}
}
