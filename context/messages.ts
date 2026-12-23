// The plugin's texts: the footer's figure and the popover.

import { contextPlugin } from "./plugin.ts";

/** Tokens short: 980, 1.7K, 151K, 1M, 1.2M. */
export function tokens(count: number): string {
	if (count < 1000) return String(Math.round(count));
	if (count < 10_000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K`;
	if (count < 1_000_000) return `${Math.round(count / 1000)}K`;
	return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

export const messages = contextPlugin.messages({
	en: {
		figure: (used: number, size: number) => `${tokens(used)}/${tokens(size)}`,
		figureName: (used: number, size: number, estimate: boolean) =>
			`Context: ${estimate ? "about " : ""}${used} of ${size} tokens used. Show what it holds`,
		model: "model",
		context: "context",
		used: (used: number, size: number, estimate: boolean) =>
			`${estimate ? "≈" : ""}${tokens(used)} of ${tokens(size)}`,
		percent,
		tokens,
		prompt: "System prompt",
		tools: "Tools",
		sections: (count: number) => `${count} ${count === 1 ? "section" : "sections"}`,
		toolCount: (count: number) => `${count} ${count === 1 ? "tool" : "tools"}`,
		noteEstimate:
			"Estimate: no answer has priced the context yet. These are the system prompt and tools, at about 4 characters a token; the question is in the total, not the rows.",
		noteCalibrated: "Approximate: sizes are scaled to the model's own count of the first request.",
		noteRaw: "Approximate: about 4 characters a token, not the model's own count.",
	},
});
