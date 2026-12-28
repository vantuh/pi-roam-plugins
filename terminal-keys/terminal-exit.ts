// A terminal whose program ends while it is shown (Ctrl+D, `exit`) is removed from the session's terminals and the
// Terminals tab closes, so the chat (or the view focused before it) is back, and the next open starts a new terminal
// instead of showing the ended one. Only a run seen ending: a terminal that had ended before it was shown is left to
// the open (`terminal-focus.ts`, which starts it again). If the keys went to the ended terminal and the chat is what
// shows after, the composer gets the focus; a terminal that ends while the person types elsewhere takes no focus.
//
// The terminals plugin keeps its list to itself and the coding app gives a tab's close only inside its area, so this
// reads their marks on the page and presses their buttons: a terminal's `data-terminal-state` turning `ended`, the
// list's × of that terminal (`data-terminals-kill`, Remove for an ended one), then the session area's tab ×
// (`data-pane-close`). A change of them in Pi Roam leaves the ended terminal shown, nothing worse. On a phone (a
// switcher, chips, no ×) nothing is removed or closed.

import { useEffect } from "react";
import { focusComposer } from "../panes-as-tabs/back-to-chat.ts";

/** The Terminals pane's id, as the area's tabs name it. */
const TERMINALS = "side:pi.terminals.pane";

/** How long the removal may take before the tab closes anyway. */
const REMOVE_MS = 2000;

/** Closes the Terminals tab in `frame`, a session's frame; `toComposer`: the chat's composer gets the focus after. */
function closeTab(frame: Element, toComposer: boolean): void {
	const close = frame.querySelector<HTMLElement>(`[data-pane-close="${CSS.escape(TERMINALS)}"]`);
	if (close === null) return;
	close.click();
	if (toComposer) focusComposer(frame);
}

/**
 * Removes ended terminal `terminal` (its × in the pane's list), then, once it is gone from the pane or after
 * `REMOVE_MS`, closes the tab: closing at once would unmount the pane with its removal in flight.
 */
function removeAndClose(frame: Element, terminal: string, toComposer: boolean): void {
	const remove = frame.querySelector<HTMLButtonElement>(
		`[data-terminals-kill="${CSS.escape(terminal)}"]:not(:disabled)`,
	);
	if (remove === null) {
		closeTab(frame, toComposer);
		return;
	}
	remove.click();
	const until = performance.now() + REMOVE_MS;
	const step = () => {
		const gone = frame.querySelector(`[data-terminals-item="${CSS.escape(terminal)}"]`) === null;
		if (gone || performance.now() >= until) closeTab(frame, toComposer);
		else requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** Removes and closes session `session`'s shown terminal when its program ends (see the file's head). */
export function useCloseEndedTerminal(session: string): void {
	useEffect(() => {
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				const element = record.target;
				if (!(element instanceof HTMLElement)) continue;
				if (record.oldValue === "ended" || element.getAttribute("data-terminal-state") !== "ended") continue;
				// Shown (not a hidden tab's) and in this session's frame.
				if (!element.isConnected || element.getClientRects().length === 0) continue;
				const frame = element.closest("[data-coding-session]");
				const terminal = element.getAttribute("data-terminal");
				if (frame?.getAttribute("data-coding-session") !== session || terminal === null) continue;
				// Read now: the removal unmounts the field, and the focus with it.
				removeAndClose(frame, terminal, element.contains(document.activeElement));
				return;
			}
		});
		observer.observe(document.body, {
			subtree: true,
			attributes: true,
			attributeOldValue: true,
			attributeFilter: ["data-terminal-state"],
		});
		return () => observer.disconnect();
	}, [session]);
}
