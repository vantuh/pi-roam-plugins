// What a context holds, counted from made-up messages: how full it is after a compaction, by the session's worker and by
// the page alone.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	type Agent,
	type ContextView,
	type EntryRecord,
	fauxAssistantMessage,
	fauxText,
	type Message,
} from "@earendil-works/pi-roam/v1/worker";
import { breakdownOf, fillOf } from "../breakdown.ts";

const AGENT = { extensions: [], model: { provider: "p", modelId: "m" } } as unknown as Agent;
const system: Message = { role: "system", content: "", sections: { rules: "r".repeat(400) }, timestamp: 0 };
const said = (chars: number): Message => ({ role: "user", content: "u".repeat(chars), timestamp: 0 });

/** An answer to a prompt of `input` tokens. */
function answer(input: number): Message {
	const message = fauxAssistantMessage([fauxText("a".repeat(40))]);
	return { ...message, usage: { ...message.usage, input, output: 10, cacheRead: 0, cacheWrite: 0 } };
}

/** Entries of one message each, their ids from `first` on; `head`: the first is a compaction keeping from `head`. */
const entriesOf = (messages: readonly Message[], first: number, head?: number) =>
	messages.map((message, at) => {
		const marker = at === 0 && head !== undefined ? { head } : {};
		return { id: first + at, kind: "made-up", model: [message], ...marker } as unknown as EntryRecord;
	});

/** The context of `kept` entries from before a compaction and `since`, the marker first among them, as Durable reads it. */
function compacted(kept: readonly EntryRecord[], since: readonly EntryRecord[]): ContextView {
	const [head, ...rest] = since;
	const entries = [head!, ...kept, ...rest];
	const contributions = entries.map((entry) => entry.model ?? []);
	const messages = contributions.flat();
	return {
		head,
		entries,
		contributions,
		messages: [system, ...messages.filter((message) => message !== system)],
	};
}

describe("after a compaction", () => {
	const kept = entriesOf([said(400), answer(150_000)], 5);

	it("doesn't take the size an answer from before it counted", () => {
		const since = entriesOf([said(800), system, said(40)], 7, 5);
		const found = breakdownOf(compacted(kept, since), AGENT);
		// The rules' 100 tokens, then 200 of the summary, 100 and 10 kept, 10 asked.
		assert.deepEqual([found?.used, found?.estimate, found?.calibrated], [420, true, false]);
		assert.equal(found?.sections[0]?.tokens, 100, "nor scales the rows by it");
		assert.equal(fillOf([...kept, ...since]), undefined, "the page can't tell");
	});

	it("takes what the first answer since counted", () => {
		const since = entriesOf([said(800), system, said(40), answer(500), said(40)], 7, 5);
		const found = breakdownOf(compacted(kept, since), AGENT);
		assert.deepEqual([found?.used, found?.estimate], [520, false]);
		assert.equal(fillOf([...kept, ...since]), 520, "and so does the page");
	});
});

it("scales the rows to what the first answer counted", () => {
	const entries = entriesOf([system, said(400), answer(400)], 1);
	const messages = entries.flatMap((entry) => entry.model ?? []);
	const view = { head: undefined, entries, contributions: messages.map((message) => [message]), messages };
	const found = breakdownOf(view, AGENT);
	assert.deepEqual([found?.used, found?.calibrated, found?.sections[0]?.tokens], [410, true, 200]);
});

it("counts what a mention brought along, which the page gets emptied", () => {
	const text = (chars: number) => ({ type: "text", text: "", emptied: { type: "text", chars } });
	const picture = { type: "text", text: "", emptied: { type: "image" } };
	const mentions = { role: "user", content: [text(4000), picture], timestamp: 0 } as unknown as Message;
	assert.equal(fillOf(entriesOf([answer(400), mentions], 1)), 410 + 1000 + 1200);
});

it("leaves an answer that failed out of the page's figure, as Durable does", () => {
	const failed = { ...answer(900), stopReason: "aborted" } as Message;
	assert.equal(fillOf(entriesOf([said(400), answer(400), said(40), failed], 1)), 420);
	assert.equal(fillOf(entriesOf([said(400), failed], 1)), undefined);
});
