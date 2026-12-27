// Escape while the Changes pane is the one shown goes back to the chat, as the key again does (`backToChat`). The
// listener sits on the window, bubbling, so a key already taken (a menu, a popup, a sheet), typed into a field (a review
// comment), or pressed while a dialog or menu is open is left alone; so is a key pressed inside another session's
// frame. pi.vcs takes no Escape of its own.

import { useEffect } from "react";
import type { BackToChat } from "../panes-as-tabs/back-to-chat.ts";

/** Something open above the pane that Escape belongs to. */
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

/** Escape in session `session` while it shows pane `pane` shows the chat (`backToChat`) instead (see the file's head). */
export function useEscapeBack(session: string, pane: string, backToChat: BackToChat): void {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (typing(event.target) || otherSession(event.target, session)) return;
			if (document.querySelector(OVERLAY) !== null) return;
			if (backToChat(pane)) event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [session, pane, backToChat]);
}
