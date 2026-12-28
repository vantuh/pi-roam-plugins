// Back to the chat from the pane a session area shows: the Terminal and Open changes keys pressed again, and Escape
// (vantuh.terminal-keys, vantuh.changes-key and this plugin; each bundles this file, so none needs another turned on).
// The host's conversation opener shows the main conversation's transcript, on a phone too, and the composer gets the
// focus once the chat shows. Which pane is shown has no API outside the area, so it is read from the page
// (`data-coding-area` on the area's element); a change of that mark in Pi Roam leaves the key opening its pane only,
// nothing worse.

import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { useOpenConversation } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback } from "react";

/** The chat's pane id, as the area names it. */
const TRANSCRIPT = "transcript";

/** How long the chat may take to show before the composer's focus is given up. */
const WAIT_MS = 1000;

/** Focuses the composer of session frame `frame` once its area shows the chat; gives up after `WAIT_MS`. */
export function focusComposer(frame: Element): void {
	const until = performance.now() + WAIT_MS;
	const step = () => {
		const field = frame.querySelector<HTMLElement>(
			"[data-composer-field] textarea, [data-composer-field] [contenteditable]",
		);
		const shown = frame.querySelector(`[data-coding-area="${TRANSCRIPT}"]`) !== null;
		if (shown && field !== null && field.getClientRects().length > 0) {
			field.focus({ preventScroll: true });
			return;
		}
		if (performance.now() < until) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** Goes back to the chat if the pane it is given is the one shown; `false`: nothing done. */
export type BackToChat = (pane: string) => boolean;

/** `BackToChat` for session `session`, whose main conversation is `conversation` (see the file's head). */
export function useBackToChat(session: string, conversation: ConversationKey): BackToChat {
	const open = useOpenConversation();
	return useCallback(
		(pane) => {
			const frame = document.querySelector(`[data-coding-session="${CSS.escape(session)}"]`);
			const area = frame?.querySelector("[data-coding-area]");
			if (open === undefined || frame == null || area?.getAttribute("data-coding-area") !== pane) return false;
			open(conversation);
			focusComposer(frame);
			return true;
		},
		[open, session, conversation],
	);
}
