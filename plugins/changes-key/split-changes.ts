// The Changes pane opens in its Split layout (side by side), not Unified. pi.vcs keeps the layout in the pane's own
// state, starting at "unified" each time the pane mounts, with no setting; so this presses the pane's Split item
// (`data-vcs-layout="split"`) once when it appears in this session's frame. A pick of Unified afterwards stays until the
// pane mounts again. A change of the mark in Pi Roam leaves the pane unified, nothing worse.

import { useEffect } from "react";

const SPLIT = '[data-vcs-layout="split"]';

/** Presses Split in session `session`'s Changes pane each time the pane shows anew (see the file's head). */
export function useSplitChanges(session: string): void {
	useEffect(() => {
		const pressed = new WeakSet<Element>();
		const press = () => {
			for (const item of document.querySelectorAll<HTMLElement>(SPLIT)) {
				if (pressed.has(item)) continue;
				if (item.closest("[data-coding-session]")?.getAttribute("data-coding-session") !== session) continue;
				pressed.add(item);
				if (item.getAttribute("aria-pressed") !== "true" && !item.hasAttribute("data-pressed")) item.click();
			}
		};
		press();
		const observer = new MutationObserver(press);
		observer.observe(document.body, { subtree: true, childList: true });
		return () => observer.disconnect();
	}, [session]);
}
