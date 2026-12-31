// Which pictures stand under which answer: made-up entries, as the page gets them, and the pages asked for when some are
// missing.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EntryId } from "@earendil-works/pi-durable";
import type { EntriesQuery } from "@earendil-works/pi-roam/v1/sessions";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { Conversation, type Seen } from "../seen.ts";

type Part = { readonly type: string };

/**
 * A conversation's entries, with holes between their ids as Durable leaves them, and each picture a tool showed named by
 * its size: 1 wide, 2 wide, …
 */
class Entries {
	readonly all: EntryRecord[] = [];
	conversation = 1;
	#pictures = 0;

	#add(kind: string, message: object, more: object = {}): this {
		const id = (this.all.length + 1) * 3;
		const entry = { id, conversationId: this.conversation, kind, model: [message], ...more };
		this.all.push(entry as unknown as EntryRecord);
		return this;
	}

	#picture(width: number): Part {
		const ref = { kind: "entry", entry: (this.all.length + 1) * 3, message: 0, part: 0 };
		return { type: "image", mimeType: "image/png", ref, width, height: 1 } as Part;
	}

	/**
	 * A message with a picture 0 wide attached, by the task that wrote it: none for a person's to an idle agent, 1 (every
	 * answer's here) for one that came in the middle of the work, another for a subagent's report.
	 */
	says(byTaskId?: number): this {
		return this.#add("pi.harness.input", { role: "user", content: [this.#picture(0)] }, byTaskId ? { byTaskId } : {});
	}

	/** A tool call and what it answered: a text, and so many pictures. */
	calls(pictures = 0): this {
		this.#add("pi.assistant", { role: "assistant", timestamp: 0, content: [{ type: "toolCall" }] }, { byTaskId: 1 });
		const content = [
			{ type: "text", text: "Done" },
			...Array.from({ length: pictures }, () => this.#picture(++this.#pictures)),
		];
		return this.#add("pi.tool-result", { role: "toolResult", content });
	}

	/** An answer written at `timestamp`; `stopReason`: a stop or a failure in its place. */
	answers(timestamp: number, stopReason = "stop"): this {
		const message = { role: "assistant", timestamp, stopReason, content: [{ type: "text" }] };
		return this.#add("pi.assistant", message, { byTaskId: 1 });
	}

	compacts(): this {
		return this.#add("pi.compaction", { role: "user", content: "A summary" });
	}

	/** The view of the newest `count` entries. */
	view(count = this.all.length): ConversationView {
		const from = this.all.length - count;
		const before = from === 0 ? {} : { before: this.all[from - 1]!.id };
		return { entries: this.all.slice(from), docs: {}, ...before } as unknown as ConversationView;
	}
}

const names = (seen: Seen | undefined) => seen?.pictures.map(({ width }) => width);

function held(view: ConversationView): Conversation {
	const conversation = new Conversation();
	conversation.merge(view);
	return conversation;
}

describe("an answer's pictures", () => {
	it("are the ones tools showed since the answer before it, in their order", () => {
		const entries = new Entries().says().calls(1).calls().calls(2).answers(10).says().calls().answers(20);
		const conversation = held(entries.says().calls(1).answers(30).view());
		assert.deepEqual(conversation.seen(10), { pictures: conversation.seen(10)!.pictures }, "nothing is missing");
		assert.deepEqual(names(conversation.seen(10)), [1, 2, 3]);
		assert.deepEqual(names(conversation.seen(20)), []);
		assert.deepEqual(names(conversation.seen(30)), [4]);
	});

	it("go on over a message that came in the middle of the work", () => {
		const conversation = held(new Entries().says().calls(1).says(1).calls(1).answers(10).view());
		assert.deepEqual(names(conversation.seen(10)), [1, 2], "and leave out what a person attached");
	});

	it("leave out a stopped turn's, whether it was writing or a tool ran", () => {
		const writing = new Entries().says().calls(1).answers(5, "aborted").says().calls(1).answers(10);
		assert.deepEqual(names(held(writing.view()).seen(10)), [2]);
		assert.deepEqual(names(held(new Entries().says().calls(1).says().answers(10).view()).seen(10)), []);
		const reported = new Entries().says().calls(1).says(2).calls(1).answers(10);
		assert.deepEqual(names(held(reported.view()).seen(10)), [2], "a subagent's report set it to work again");
		assert.deepEqual(names(held(reported.view(5)).seen(10)), [2], "nor for a moment, while the call isn't there");
	});

	it("keep those from before a failure that was tried again", () => {
		const again = new Entries().says().calls(1).answers(5, "error").compacts().calls(1).answers(10);
		assert.deepEqual(names(held(again.view()).seen(10)), [1, 2]);
	});

	it("leave out what a fork has from the conversation it was made from", () => {
		const entries = new Entries().says().calls(1);
		entries.conversation = 2;
		assert.deepEqual(names(held(entries.says(1).calls(1).answers(10).view()).seen(10)), [2]);
	});

	it("stay the same object while more is written", () => {
		const entries = new Entries().says().calls(1).answers(10);
		const conversation = held(entries.view());
		const seen = conversation.seen(10);
		conversation.merge(entries.says().calls(1).answers(20).view());
		assert.equal(conversation.seen(10), seen);
	});
});

describe("pictures from before what the page holds", () => {
	/** Pages as the server gives them, five entries at most, and what was asked. */
	function pages({ all }: Entries) {
		const asked: number[] = [];
		const read = async (query: EntriesQuery) => {
			const maxEntry = Number(query.maxEntry);
			asked.push(maxEntry);
			const until = all.filter(({ id }) => id <= maxEntry).length;
			const from = Math.max(0, until - 5);
			return { items: all.slice(from, until), more: from > 0 };
		};
		return { asked, read };
	}

	it("are asked for until the whole turn is there, each page once", async () => {
		const entries = new Entries().says().answers(5).says();
		for (let call = 0; call < 7; call++) entries.calls(1);
		const conversation = held(entries.answers(10).view(5));
		assert.deepEqual(names(conversation.seen(10)), [6, 7], "what is there already shows");
		const { asked, read } = pages(entries);
		await Promise.all([conversation.complete(10, undefined, read), conversation.complete(10, undefined, read)]);
		assert.deepEqual(names(conversation.seen(10)), [1, 2, 3, 4, 5, 6, 7]);
		assert.deepEqual(asked, [41, 29, 17]);
	});

	it("aren't asked for before the view came, which mostly has them", async () => {
		const entries = new Entries().says().calls(1).answers(10);
		const conversation = new Conversation();
		const { asked, read } = pages(entries);
		const completed = conversation.complete(10, 12 as EntryId, read);
		await new Promise((resolve) => setImmediate(resolve));
		conversation.merge(entries.view());
		await completed;
		assert.deepEqual(asked, []);
	});

	it("are found from the answer's own entry when that isn't held either", async () => {
		const entries = new Entries().says().calls(1).answers(10);
		for (let turn = 0; turn < 10; turn++) entries.says().answers(100 + turn);
		const conversation = held(entries.view(4));
		const { asked, read } = pages(entries);
		await conversation.complete(10, undefined, read);
		assert.equal(conversation.seen(10), undefined);
		await conversation.complete(10, 12 as EntryId, read);
		assert.deepEqual(names(conversation.seen(10)), [1]);
		assert.deepEqual(asked, [12]);
	});
});
