// What a conversation's context holds, from the messages its next request sends (Durable's `ContextView.messages`):
// the system messages replayed in order, as pi-ai does (a section set in place, `null` removes it; tools removed, then
// added), each section and tool sized at about 4 characters a token. The fill is the newest priced answer's count
// plus an estimate of what came after it; before any answer, the estimate of everything.
//
// The rows are calibrated on the first answer in context: its prompt as the provider counted it over what the same
// prompt estimates to. Only when nothing but system messages and user text came before it (an image, a tool result:
// nothing honest to compare with), else the rows stay raw estimates.

import type { Agent, AssistantMessage, Message, SystemMessage } from "@earendil-works/pi-roam/v1/worker";
import type { Breakdown, Part } from "./own.ts";

const CHARS_PER_TOKEN = 4;
/** pi-ai's estimate of an image. */
const IMAGE_TOKENS = 1200;
const PREVIEW = 160;

const estimate = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

/** One line of `text`, without a `<tag>…</tag>` wrapper around all of it. */
function previewOf(text: string): string {
	const inner = text
		.trim()
		.replace(/^<[^>\s]+>/, "")
		.replace(/<\/[^>\s]+>$/, "");
	return inner.trim().replace(/\s+/g, " ").slice(0, PREVIEW);
}

/** An answer's tokens as the provider counted them: prompt, cache and output; 0 for one stopped before its stream. */
function counted(message: AssistantMessage): number {
	const { input, output, cacheRead, cacheWrite } = message.usage;
	return input + output + cacheRead + cacheWrite;
}

/** The text of a system message's base content. */
function contentOf(message: SystemMessage): string {
	return typeof message.content === "string" ? message.content : message.content.map((part) => part.text).join("");
}

/** The prompt `messages` leave the model with: its sections and tools in order, each estimated. */
function promptOf(messages: readonly Message[]): { sections: Part[]; tools: Part[] } {
	const sections = new Map<string, string>();
	const tools = new Map<string, Part>();
	let content = "";
	for (const message of messages) {
		if (message.role !== "system") continue;
		const text = contentOf(message);
		if (text !== "") content += text;
		for (const [key, value] of Object.entries(message.sections ?? {})) {
			if (value === null) sections.delete(key);
			else sections.set(key, value);
		}
		for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name);
		for (const tool of message.toolsAdded ?? [])
			tools.set(tool.name, {
				name: tool.name,
				preview: previewOf(tool.description),
				tokens: estimate(JSON.stringify(tool).length),
			});
	}
	const rows = [...sections].map(([name, text]) => ({
		name,
		preview: previewOf(text),
		tokens: estimate(text.length),
	}));
	// Durable writes no base text; another writer may.
	if (content !== "") rows.unshift({ name: "content", preview: previewOf(content), tokens: estimate(content.length) });
	return { sections: rows, tools: [...tools.values()] };
}

/** A non-system message's estimated tokens. */
function messageTokens(message: Message): number {
	switch (message.role) {
		case "system":
			return 0;
		case "user": {
			if (typeof message.content === "string") return estimate(message.content.length);
			return message.content.reduce(
				(sum, part) => sum + (part.type === "text" ? estimate(part.text.length) : IMAGE_TOKENS),
				0,
			);
		}
		case "assistant": {
			let chars = 0;
			for (const part of message.content) {
				if (part.type === "text") chars += part.text.length;
				else if (part.type === "thinking") chars += part.thinking.length;
				else chars += part.name.length + JSON.stringify(part.arguments).length;
			}
			return estimate(chars);
		}
		case "toolResult":
			return message.content.reduce(
				(sum, part) => sum + (part.type === "text" ? estimate(part.text.length) : IMAGE_TOKENS),
				0,
			);
	}
}

const sum = (parts: readonly Part[]): number => parts.reduce((total, part) => total + part.tokens, 0);

/**
 * Real tokens per estimated one: the first priced answer's prompt over what the messages before it estimate to.
 * `undefined` when anything but system messages and user text came before it.
 */
function scaleOf(messages: readonly Message[]): number | undefined {
	const index = messages.findIndex((message) => message.role === "assistant" && counted(message) > 0);
	const answer = messages[index];
	if (answer?.role !== "assistant") return undefined;
	const before = messages.slice(0, index);
	const prompt = promptOf(before);
	let estimated = sum(prompt.sections) + sum(prompt.tools);
	for (const message of before) {
		if (message.role === "system") continue;
		if (message.role !== "user") return undefined;
		if (typeof message.content !== "string" && message.content.some((part) => part.type !== "text")) return undefined;
		estimated += messageTokens(message);
	}
	const { input, cacheRead, cacheWrite } = answer.usage;
	const actual = input + cacheRead + cacheWrite;
	return estimated > 0 && actual > 0 ? actual / estimated : undefined;
}

/**
 * One row per extension that put two or more tools in the prompt, named after it, holding its tools; a lone tool keeps
 * a row of its own. A group sits where its first tool did.
 */
function groupTools(tools: readonly Part[], owner: ReadonlyMap<string, string>): Part[] {
	const children = new Map<string, Part[]>();
	for (const tool of tools) {
		const name = owner.get(tool.name);
		if (name !== undefined) children.set(name, [...(children.get(name) ?? []), tool]);
	}
	const rows: Part[] = [];
	const shown = new Set<string>();
	for (const tool of tools) {
		const name = owner.get(tool.name);
		const group = name === undefined ? undefined : children.get(name);
		if (name === undefined || group === undefined || group.length < 2) rows.push(tool);
		else if (!shown.has(name)) {
			shown.add(name);
			rows.push({
				name,
				preview: group.map((child) => child.name).join(", "),
				tokens: sum(group),
				parts: group,
			});
		}
	}
	return rows;
}

/** The short name of an extension: its code-mode namespace, else its name without the plugin's prefix. */
function extensionName(extension: Agent["extensions"][number]): string {
	return extension.namespace?.name ?? extension.name.split(".").at(-1) ?? extension.name;
}

/** The breakdown of a context whose next request sends `messages`, for `agent`; `null` before a system prompt. */
export function breakdownOf(messages: readonly Message[], agent: Agent): Breakdown | null {
	if (!messages.some((message) => message.role === "system")) return null;
	const owner = new Map<string, string>();
	for (const extension of agent.extensions)
		for (const tool of extension.tools ?? [])
			if (!owner.has(tool.name)) owner.set(tool.name, extensionName(extension));
	const last = messages.findLastIndex((message) => message.role === "assistant" && counted(message) > 0);
	const answer = messages[last];
	const prompt = promptOf(messages);
	const scale = answer === undefined ? undefined : scaleOf(messages);
	const scaled = (part: Part): Part => ({ ...part, tokens: Math.round(part.tokens * (scale ?? 1)) });
	const sections = prompt.sections.map(scaled);
	const tools = groupTools(prompt.tools.map(scaled), owner);
	if (answer?.role !== "assistant") {
		const model = agent.model === undefined ? null : `${agent.model.provider}/${agent.model.modelId}`;
		const asked = messages.reduce((total, message) => total + messageTokens(message), 0);
		return { model, used: sum(sections) + sum(tools) + asked, estimate: true, calibrated: false, sections, tools };
	}
	const after = messages.slice(last + 1).reduce((total, message) => total + messageTokens(message), 0);
	return {
		model: `${answer.provider}/${answer.model}`,
		used: counted(answer) + after,
		estimate: false,
		calibrated: scale !== undefined,
		sections,
		tools,
	};
}
