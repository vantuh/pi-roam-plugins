// The Changes pane opens in its Split layout (side by side), not Unified. pi.vcs keeps the layout in the pane's own
// state, starting at "unified" each time the pane mounts, with no setting; so this presses the pane's Split item
// (`data-vcs-layout="split"`) once, when it comes: a moment after the pane, once the repository was read. A pick of
// Unified afterwards stays until the pane mounts again. A change of the mark in Pi Roam leaves the pane unified, nothing
// worse.
//
// A page changes at every word an agent writes, so it is watched only while this session shows its Changes pane (the
// active tab of its group, in the area as `area.ts` reads it), and only inside the session's frame.

import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { groupOf, type PaneNode } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useState } from "react";
import { Areas } from "./area.ts";
import { CHANGES, frameOf } from "./panes.ts";

const SPLIT = '[data-vcs-layout="split"]';

/** Presses Split in session `session`'s Changes pane each time the pane mounts anew (see the file's head). */
export function useSplitChanges(session: string): void {
	const [area] = usePageSlot(Areas, session);
	const shown = groupOf(area.tree as unknown as PaneNode, CHANGES)?.active === CHANGES;
	const [pressed] = useState(() => new WeakSet<Element>());
	useEffect(() => {
		const frame = frameOf(session);
		if (!shown || frame === null) return;
		const press = () => {
			for (const item of frame.querySelectorAll<HTMLElement>(SPLIT)) {
				if (pressed.has(item)) continue;
				pressed.add(item);
				if (item.getAttribute("aria-pressed") !== "true" && !item.hasAttribute("data-pressed")) item.click();
			}
		};
		press();
		const observer = new MutationObserver(press);
		observer.observe(frame, { subtree: true, childList: true });
		return () => observer.disconnect();
	}, [session, shown, pressed]);
}
