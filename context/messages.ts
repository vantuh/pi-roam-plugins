// The popover's texts.

import { formatNumber } from "@earendil-works/pi-roam/v1";
import { contextPlugin } from "./plugin.ts";

const COMPACT: Intl.NumberFormatOptions = { notation: "compact", maximumFractionDigits: 1 };

/** Characters as tokens, 4 a token, in short (12.3K): both as Session Info does it. */
const tokens = (chars: number): string => formatNumber(Math.ceil(chars / 4), COMPACT);

const counted = (one: string) => (count: number) => `${count} ${count === 1 ? one : `${one}s`}`;

export const messages = contextPlugin.messages({
	en: {
		tokens,
		prompt: "System prompt",
		tools: "Tools",
		messages: "Messages",
		sections: counted("section"),
		toolCount: counted("tool"),
		messageCount: counted("message"),
		resultCount: counted("result"),
		count: (count: number) => String(count),
		user: "user",
		assistant: "assistant",
		toolResult: "tool results",
		note: "Estimates, about 4 characters a token, so they don't add up to the count above.",
		sessionInfo: "Open Session Info",
	},
});
