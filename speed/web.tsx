// The output speed of a conversation's newest answer, as a figure in the session composer's footer. It reads the
// conversation's view the transcript already holds (`AgentConversation`'s `view`): every committed answer carries its
// output tokens and `durationMs` (from the request's start to its last token), so it needs no hook on the worker.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { guarded } from "../projects/wrap.tsx";
import { messages } from "./messages.ts";
import { speedPlugin } from "./plugin.ts";
import styles from "./speed.module.css";

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "footer", part: speedPlugin.id("rate"), component: guarded("speed", Speed) });
	self.contribute(Translations, messages.translations);
});

/**
 * `durationMs` includes the wait for the first token, which can't be told apart from it: a short or instant answer would
 * show that wait, not a speed, so it shows nothing.
 */
const MIN_WINDOW_MS = 250;
const MIN_OUTPUT_TOKENS = 20;

const READ = ["view"] as const;

/** The figure of the composer's conversation; nothing outside a session's composer or before a long enough answer. */
function Speed({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	const hold = useHeld(
		AgentConversation,
		session === undefined || conversation === undefined ? undefined : { session, conversation },
		READ,
	);
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	const entries = view?.entries;
	const rate = useMemo(() => (entries === undefined ? undefined : newestRate(entries)), [entries]);
	const { t } = useMessages(messages);
	if (rate === undefined) return null;
	return (
		<span className={styles.speed} data-vantuh-speed="" title={t("title", rate)}>
			{t("figure", rate)}
		</span>
	);
}

/** Tokens a second of the newest answer among `entries`; `undefined` when it is too short to say. */
function newestRate(entries: ConversationView["entries"]): number | undefined {
	for (let index = entries.length - 1; index >= 0; index--) {
		const messages = entries[index]?.model;
		if (messages === undefined) continue;
		for (let at = messages.length - 1; at >= 0; at--) {
			const message = messages[at];
			if (message?.role !== "assistant") continue;
			const { durationMs } = message;
			const { output } = message.usage;
			if (durationMs === undefined || durationMs < MIN_WINDOW_MS || output < MIN_OUTPUT_TOKENS) return undefined;
			return output / (durationMs / 1000);
		}
	}
	return undefined;
}
