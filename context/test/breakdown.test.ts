// The popover's rows from a made-up answer of Session Info's.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { breakdownOf, type Part } from "../breakdown.ts";
import type { ConversationDetail } from "../session-info.ts";

const WORDS = {
	user: "user",
	assistant: "assistant",
	toolResult: "tool results",
	messages: (count: number) => `${count} messages`,
	results: (count: number) => `${count} results`,
};

const tool = (name: string, chars: number) => ({ name, description: "d".repeat(chars - 2), parameters: {} });
const message = (role: "user" | "assistant" | "toolResult", chars: number, tool?: string, images = 0) => ({
	role,
	chars,
	images,
	...(tool === undefined ? {} : { tool }),
});

const DETAIL: ConversationDetail = {
	agent: {
		extensions: [
			{
				name: "vantuh.team",
				namespace: "vantuh__team__team",
				tools: ["vantuh__team__team__memory", "vantuh__team__team__submit"],
			},
			{ name: "pi.handoff", namespace: null, tools: ["handoff"] },
		],
	},
	prompt: {
		content: "",
		sections: [{ key: "where", text: "<where>\nYou are\n  here.\n</where>" }],
		tools: [
			tool("vantuh__team__team__memory", 100),
			tool("handoff", 40),
			tool("vantuh__team__team__submit", 60),
			tool("pi__terminals__tools__open", 80),
		],
		systemEntries: [2],
	},
	context: {
		head: null,
		messages: [
			message("user", 10),
			message("assistant", 20),
			message("toolResult", 30, "pi__terminals__tools__open"),
			message("toolResult", 50, "read"),
			message("toolResult", 5, "pi__things__workspace__open", 1),
			message("toolResult", 60, "read"),
			message("assistant", 40),
		],
	},
};

const row = ({ name, short = name, preview, chars }: Part) => [short, preview, chars];

describe("what the context holds", () => {
	const found = breakdownOf(DETAIL, WORDS)!;

	it("shows a section by its text, without the tag around it", () => {
		assert.deepEqual(found.sections.map(row), [["where", "You are here.", 32]]);
	});

	it("folds the tools of one plugin into a row", () => {
		assert.deepEqual(
			found.tools.map((part) => [part.short, part.chars]),
			[
				["team", 160],
				["handoff", 40],
				["open", 80],
			],
		);
		assert.equal(found.tools[0]?.preview, "memory, submit");
		assert.deepEqual(
			found.tools[0]?.parts?.map((part) => [part.name, part.short]),
			[
				["vantuh__team__team__memory", "memory"],
				["vantuh__team__team__submit", "submit"],
			],
		);
	});

	it("sums the messages by who wrote them, the results by tool, the biggest first", () => {
		assert.equal(found.messageCount, 7);
		assert.deepEqual(found.messages.map(row), [
			["user", "1 messages", 10],
			["assistant", "2 messages", 60],
			["tool results", "4 results", 4945],
		]);
		assert.deepEqual(found.messages[2]?.parts?.map(row), [
			["things__open", "1 results", 4805],
			["read", "2 results", 110],
			["terminals__open", "1 results", 30],
		]);
	});
});

it("has nothing to show before a system prompt was sent, nor after a compaction until it is sent again", () => {
	const { prompt, context } = DETAIL;
	assert.equal(breakdownOf({ ...DETAIL, prompt: { ...prompt, systemEntries: [] } }, WORDS), undefined);
	const compacted = { ...DETAIL, context: { ...context, head: 9 } };
	assert.equal(breakdownOf(compacted, WORDS), undefined);
	assert.notEqual(breakdownOf({ ...compacted, prompt: { ...prompt, systemEntries: [2, 10] } }, WORDS), undefined);
});
