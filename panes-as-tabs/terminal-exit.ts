// A terminal whose program ends while it is shown is removed from the session's terminals and its tab closes, so the
// chat (or the view focused before it) is back, and the next open starts a new one. Only one with nothing left to read:
// the person opened it, and it ended without an error or by their Ctrl+D. A shell that Ctrl+D ends hands on the exit
// code of the last command, so after a failed one the code alone would look like an error. Any other stays with what it
// printed, as does one that ended while it wasn't shown, or whose end nobody can explain (no exit code). If the keys went
// to the closed terminal, the composer gets the focus; one that ends while the person types elsewhere takes no focus.
//
// Who opened it and how it ended is in `terminals.ts`. The coding app gives a tab's close only inside its area, so this
// presses the page's buttons: the × of that terminal in the pane's list (`data-terminals-kill`), which has the pane
// forget it too, then the tab's (`data-pane-close`). A change of them in Pi Roam leaves the ended terminal shown. On a
// phone (a switcher, chips, no ×) nothing is removed or closed.

import { useEffect, useRef } from "react";
import { focusComposer } from "./back-to-chat.ts";
import { frameOf, TERMINALS } from "./panes.ts";
import type { TerminalRow } from "./terminals.ts";

/** How long the removal may take before the tab closes anyway. */
const REMOVE_MS = 2000;

/** How soon after Ctrl+D a program has to end for it to be why: a command still running may take it as its own. */
const CTRL_D_MS = 2000;

/** Whether terminal `row` ended with nothing left to read, by its exit code alone. */
export function endedWell({ opener, run }: TerminalRow): boolean {
	return opener.kind === "person" && run.kind === "ended" && run.exitCode === 0;
}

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

/** Removes and closes session `session`'s shown terminal, one of `rows`, when it ends well (see the file's head). */
export function useCloseEndedTerminal(session: string, rows: readonly TerminalRow[] | undefined): void {
	const running = useRef<ReadonlySet<string>>(new Set());
	const ctrlD = useRef<{ readonly terminal: string; readonly at: number } | undefined>(undefined);
	useEffect(() => {
		const frame = frameOf(session);
		const onKey = (event: KeyboardEvent) => {
			// By its place too: on a Cyrillic keyboard the key says "в".
			if (!event.ctrlKey || (event.key !== "d" && event.code !== "KeyD") || !(event.target instanceof Element))
				return;
			const terminal = event.target.closest("[data-terminal]")?.getAttribute("data-terminal");
			if (terminal != null) ctrlD.current = { terminal, at: performance.now() };
		};
		frame?.addEventListener("keydown", onKey);
		return () => frame?.removeEventListener("keydown", onKey);
	}, [session]);
	useEffect(() => {
		if (rows === undefined) return;
		const before = running.current;
		running.current = new Set(rows.flatMap(({ terminal, run }) => (run.kind === "running" ? [terminal] : [])));
		const frame = frameOf(session);
		for (const row of rows) {
			if (row.run.kind !== "ended" || !before.has(row.terminal)) continue;
			const pressed = ctrlD.current;
			const byCtrlD = pressed?.terminal === row.terminal && performance.now() - pressed.at < CTRL_D_MS;
			if (!endedWell(row) && !(byCtrlD && row.opener.kind === "person")) continue;
			const shown = frame?.querySelector(`[data-terminal="${CSS.escape(row.terminal)}"]`);
			if (frame == null || shown == null || shown.getClientRects().length === 0) continue;
			// Read now: the removal unmounts the field, and the focus with it.
			removeAndClose(frame, row.terminal, shown.contains(document.activeElement));
			return;
		}
	}, [rows, session]);
}
