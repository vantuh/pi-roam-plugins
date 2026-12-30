// Escape while Steps or Changes is the pane a session shows goes back to the chat (`back-to-chat.ts`). The listener sits
// on the window, bubbling, so anything that takes Escape first (a menu, a popup, a sheet) keeps it: a key already handled
// (`defaultPrevented`), typed into a field (a review comment, a terminal), or pressed while a dialog or menu is open is
// left alone; so is a key pressed inside another session's frame. Neither pane takes an Escape of its own.

import { useEffect } from "react";
import type { BackToChat } from "./back-to-chat.ts";
import { CHANGES, STEPS } from "./panes.ts";

/** Something open above the area that Escape belongs to. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether `target` takes typed keys. */
function typing(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || target.closest("input, textarea, select, [data-terminal-input]") !== null)
	);
}

/** Whether `target` sits inside a session frame other than `session`'s. */
function otherSession(target: EventTarget | null, session: string): boolean {
	if (!(target instanceof Element)) return false;
	const frame = target.closest("[data-coding-session]");
	return frame !== null && frame.getAttribute("data-coding-session") !== session;
}

/** Goes back to session `session`'s chat (`backToChat`) at Escape while it shows Steps or Changes. */
export function useEscape(session: string, backToChat: BackToChat): void {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (typing(event.target) || otherSession(event.target, session)) return;
			if (document.querySelector(OVERLAY) !== null) return;
			if (backToChat(STEPS) || backToChat(CHANGES)) event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [session, backToChat]);
}
