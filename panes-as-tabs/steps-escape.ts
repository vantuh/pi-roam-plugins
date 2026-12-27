// Escape while the Steps pane is the session area's focused view goes back to the chat (`back-to-chat.ts`). The
// listener sits on the window, bubbling, so anything that takes Escape first (a menu, a popup, a sheet) keeps it: a key
// already handled (`defaultPrevented`), typed into a field, or pressed while a dialog or menu is open is left alone.

import { useEffect } from "react";
import type { BackToChat } from "./back-to-chat.ts";

/** The Steps pane's id, as the session area names it. */
const STEPS = "side:pi.transcript.steps";

/** Something open above the area that Escape belongs to. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether `target` takes typed keys. */
function typing(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || target.closest("input, textarea, select, [data-terminal-input]") !== null)
	);
}

/** Goes back to session `session`'s chat (`backToChat`) at Escape while its Steps pane is shown (see the file's head). */
export function useStepsEscape(session: string, backToChat: BackToChat): void {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (typing(event.target) || document.querySelector(OVERLAY) !== null) return;
			// Only the session view the key was pressed in (or none focused): another view's Steps stays.
			const frame = document.querySelector(`[data-coding-session="${CSS.escape(session)}"]`);
			const target = event.target instanceof Node ? event.target : null;
			if (target !== null && target !== document.body && frame?.contains(target) !== true) return;
			if (backToChat(STEPS)) event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [session, backToChat]);
}
