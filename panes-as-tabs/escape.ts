// Escape while Steps or Changes is the pane a session shows goes back to the chat (`back-to-chat.ts`), unless it was
// pressed inside another session's frame, or is somebody else's (`../projects/escape.ts`). Neither pane takes an Escape
// of its own.

import { useCallback } from "react";
import { useEscape } from "../projects/escape.ts";
import type { BackToChat } from "./back-to-chat.ts";
import { CHANGES, STEPS } from "./panes.ts";

/** Whether `target` sits inside a session frame other than `session`'s. */
function otherSession(target: EventTarget | null, session: string): boolean {
	if (!(target instanceof Element)) return false;
	const frame = target.closest("[data-coding-session]");
	return frame !== null && frame.getAttribute("data-coding-session") !== session;
}

/** Goes back to session `session`'s chat (`backToChat`) at Escape while it shows Steps or Changes. */
export function useEscapeToChat(session: string, backToChat: BackToChat): void {
	useEscape(
		useCallback(
			(target) => !otherSession(target, session) && (backToChat(STEPS) || backToChat(CHANGES)),
			[session, backToChat],
		),
	);
}
