// The popover's rows, from what Session Info reads of a conversation: its characters, summed and grouped.

import { groupNames, shortNames, toolNames } from "./names.ts";
import type { ConversationDetail } from "./session-info.ts";

/** An image as pi-ai estimates it. Session Info says how many there are, but leaves them out of its sizes. */
const IMAGE_CHARS = 4800;
const PREVIEW = 160;

/** One row; `parts` are those it folds: the tools of one extension, or the results of each tool. */
export type Part = {
	readonly name: string;
	/** `name` in short, where it has one. */
	readonly short?: string;
	readonly preview: string;
	readonly chars: number;
	readonly parts?: readonly Part[];
};

export type Breakdown = {
	readonly sections: readonly Part[];
	readonly tools: readonly Part[];
	readonly messages: readonly Part[];
	readonly messageCount: number;
};

/** What the message rows are called, and how many each holds. */
export type Words = {
	readonly user: string;
	readonly assistant: string;
	readonly toolResult: string;
	messages(count: number): string;
	results(count: number): string;
};

/** `undefined` before a system prompt was sent: in a new session, and after a compaction until the next message. */
export function breakdownOf({ agent, prompt, context }: ConversationDetail, words: Words): Breakdown | undefined {
	if (!prompt.systemEntries.some((entry) => entry > (context.head ?? 0))) return undefined;
	const { user = [], assistant = [], toolResult = [] } = Object.groupBy(context.messages, ({ role }) => role);
	const results = withShort(
		[...Map.groupBy(toolResult, ({ tool }) => tool ?? "")].map(([name, found]) => ({
			name,
			preview: words.results(found.length),
			chars: sizeOf(found),
		})),
	);
	const messages: Part[] = [
		{ name: words.user, preview: words.messages(user.length), chars: sizeOf(user) },
		{ name: words.assistant, preview: words.messages(assistant.length), chars: sizeOf(assistant) },
		{
			name: words.toolResult,
			preview: words.results(toolResult.length),
			chars: sizeOf(toolResult),
			parts: results.sort((a, b) => b.chars - a.chars),
		},
	];
	const sections = prompt.sections.map(({ key, text }) => ({
		name: key,
		preview: previewOf(text),
		chars: text.length,
	}));
	// Durable writes no base text; another writer may.
	if (prompt.content !== "")
		sections.unshift({ name: "content", preview: previewOf(prompt.content), chars: prompt.content.length });
	const tools = prompt.tools.map(({ name, description, parameters }) => ({
		name,
		preview: previewOf(description),
		chars: description.length + JSON.stringify(parameters).length,
	}));
	return {
		sections,
		tools: groupTools(tools, agent.extensions),
		messages: messages.filter(({ chars }) => chars > 0),
		messageCount: user.length + assistant.length + toolResult.length,
	};
}

/** One line of `text`, without a `<tag>…</tag>` wrapper around all of it. */
function previewOf(text: string): string {
	const inner = text
		.trim()
		.replace(/^<[^>\s]+>/, "")
		.replace(/<\/[^>\s]+>$/, "");
	return inner.trim().replace(/\s+/g, " ").slice(0, PREVIEW);
}

const sizeOf = (messages: ConversationDetail["context"]["messages"]): number =>
	messages.reduce((sum, { chars, images }) => sum + chars + images * IMAGE_CHARS, 0);

export const totalOf = (parts: readonly Part[]): number => parts.reduce((sum, { chars }) => sum + chars, 0);

/** `parts`, all of tools, with short names that tell them apart. */
function withShort(parts: readonly Part[]): Part[] {
	const short = shortNames(parts.map(({ name }) => [name, toolNames(name)]));
	return parts.map((part) => ({ ...part, short: short.get(part.name)! }));
}

/**
 * One row per extension that put two or more tools in the prompt, named after it, where its first tool stood; a lone
 * tool keeps a row of its own.
 */
function groupTools(tools: readonly Part[], extensions: ConversationDetail["agent"]["extensions"]): Part[] {
	const owner = new Map<string, string>();
	for (const { name, namespace, tools: own } of extensions)
		for (const tool of own) if (!owner.has(tool)) owner.set(tool, namespace ?? name);
	const rows = [...Map.groupBy(tools, ({ name }) => owner.get(name) ?? name)].map(([name, found]) => {
		if (found.length < 2) return found[0]!;
		const parts = withShort(found);
		return { name, preview: parts.map((part) => part.short).join(", "), chars: totalOf(parts), parts };
	});
	const short = shortNames(
		rows.map((row) => [row.name, row.parts === undefined ? toolNames(row.name) : groupNames(row.name)]),
	);
	return rows.map((row) => ({ ...row, short: short.get(row.name)! }));
}
