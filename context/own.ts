// The plugin's own names, shared by its worker and page facets: `ContextBreakdown`, the session's worker read of what a
// conversation's context holds, and the shape it answers (`unknown` on the wire, typed here).

import { method, obj, Session, SessionId, unknown } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { contextPlugin } from "./plugin.ts";

/**
 * What a conversation's context holds, read on the session's worker. Configure (Editor) gives it: the rows preview
 * the system prompt, which holds the agents' instructions and files read where they work, as the Session Info pane does.
 */
export const ContextBreakdown = contextPlugin.remote("breakdown", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: {},
	methods: {
		/** Conversation `conversation`'s `Breakdown`, or `null` before its first request carries a system prompt. */
		breakdown: method(obj({ conversation: ConversationKey }), unknown()),
	},
	ticks: { configure: { gives: ["breakdown"] } },
});

/** One row: a section or a tool; `parts` holds an extension's tools when it put two or more in the prompt. */
export type Part = {
	readonly name: string;
	readonly preview: string;
	readonly tokens: number;
	readonly parts?: readonly Part[];
};

export type Breakdown = {
	/** `provider/model` of the newest answer, else of the agent's model; `null` without either. */
	readonly model: string | null;
	/** Tokens in the context: the newest priced answer's, plus an estimate of what came after it. */
	readonly used: number;
	/** No answer priced the context yet: `used` and the rows are estimates from their text. */
	readonly estimate: boolean;
	/** The rows are scaled to the model's own count of the first request in context; else raw estimates. */
	readonly calibrated: boolean;
	readonly sections: readonly Part[];
	readonly tools: readonly Part[];
};
