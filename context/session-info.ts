// What Pi Roam's Session Info reads of a conversation on the session's worker. That plugin keeps its declaration to itself
// (`debug/own.ts`), so this is a copy, and Chord takes it only while it is the same in every member, also those not used
// here. Once Pi Roam changes its own, the popover is Pi's again: compare the two files then. The answers are `unknown`
// on the wire; `ConversationDetail` types only what is read here.

import { int, method, obj, opt, plugin, Session, SessionId, unknown, whileFollowed } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";

export const SessionDebug = plugin("pi.debug").remote("session-debug", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: { tasks: whileFollowed(unknown()) },
	methods: {
		overview: method(obj({}), unknown()),
		conversation: method(obj({ conversation: ConversationKey }), unknown()),
		steps: method(
			obj({
				conversation: ConversationKey,
				before: opt(int({ min: 1 })),
				limit: int({ min: 1, max: 200 }),
			}),
			unknown(),
		),
		entry: method(obj({ conversation: ConversationKey, entry: int({ min: 1 }) }), unknown()),
		inspect: method(obj({}), unknown()),
	},
	ticks: {
		configure: { gives: ["tasks", "overview", "conversation", "steps", "entry", "inspect"] },
	},
});

export type ConversationDetail = {
	readonly agent: {
		readonly extensions: readonly {
			readonly name: string;
			readonly namespace: string | null;
			readonly tools: readonly string[];
		}[];
	};
	/** The system prompt and the tools the model has, from the `systemEntries` in context. */
	readonly prompt: {
		readonly content: string;
		readonly sections: readonly { readonly key: string; readonly text: string }[];
		readonly tools: readonly { readonly name: string; readonly description: string; readonly parameters: unknown }[];
		readonly systemEntries: readonly number[];
	};
	readonly context: {
		/** The entry of the newest compaction or reset. */
		readonly head: number | null;
		readonly messages: readonly {
			readonly role: "system" | "user" | "assistant" | "toolResult";
			readonly chars: number;
			readonly images: number;
			readonly tool?: string;
		}[];
	};
};
