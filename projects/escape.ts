// Escape where nothing on the page holds a focus to hear it on, here on the dashboard and in `../panes-as-tabs`. The
// listener sits on the window, bubbling, so anything that takes Escape first (a menu, a popup, a sheet) keeps it: a key
// already handled (`defaultPrevented`), typed into a field, or pressed while a dialog or menu is open is left alone.

import { useEffect } from "react";

/** Something open above the page that Escape belongs to. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether `target` takes typed keys. */
function typing(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || target.closest("input, textarea, select, [data-terminal-input]") !== null)
	);
}

/** Does `act` at an Escape nothing else takes; it says whether it did something, which is then all that Escape does. */
export function useEscape(act: (target: EventTarget | null) => boolean): void {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (typing(event.target) || document.querySelector(OVERLAY) !== null) return;
			if (act(event.target)) event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [act]);
}
