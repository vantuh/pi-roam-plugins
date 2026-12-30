// After the Terminals pane opens: the focus in the shown terminal's field, so keys go to its program at once, and for the
// key a new terminal where none runs. An ended one with something left to read (`terminal-exit.ts`) isn't replaced: the
// new one opens beside it, and it stays in the pane's list. The terminals plugin keeps its list and its field to itself,
// so this reads its marks on the page (`data-terminals-pane`, `data-terminals-empty`, `data-terminals-list`,
// `data-terminals-new`, `data-terminals-again`, `data-terminal`, `data-terminal-state`, `data-terminal-input`): a change
// of them in Pi Roam leaves the pane as it opens on its own, nothing worse.
//
// Why the focus needs a hand: the pane focuses its field when its body takes the focus, but a pane drawn anew right
// after it opened (moved into the transcript's group by `as-tabs.ts`) leaves the focus where it was (the composer). So
// the watch goes on a moment after the field is focused, and focuses it again while something else took it.

/** How long the pane may take to load its terminals (and a new one to start) before this gives up. */
const WAIT_MS = 3000;

/** How long the focus is held in the field after it first got it: the move and the redraw settle in it. */
const SETTLE_MS = 600;

/** The last of `selector`'s elements drawn and shown (not in a hidden tab), if several areas show a terminal. */
function shown(selector: string): HTMLElement | undefined {
	return [...document.querySelectorAll<HTMLElement>(selector)].findLast((each) => each.getClientRects().length > 0);
}

/** A running terminal's field, shown. */
const FIELD = '[data-terminals-pane] [data-terminal]:not([data-terminal-state="ended"]) [data-terminal-input]';

/**
 * What starts a terminal in the pane as it is, enabled: the empty pane's New, an ended terminal's Start again (a new one
 * in its place, the ended one removed) where it is `replaced`, else the list's New. A phone has no list: there an ended
 * one to read stays shown.
 */
function starter(replaced: (terminal: string) => boolean): HTMLElement | undefined {
	const ended = shown('[data-terminals-pane] [data-terminal-state="ended"]')?.getAttribute("data-terminal");
	if (ended == null) return shown("[data-terminals-empty] button[data-terminals-new]:not(:disabled)");
	return shown(
		replaced(ended)
			? "[data-terminals-pane] button[data-terminals-again]:not(:disabled)"
			: "[data-terminals-list] button[data-terminals-new]:not(:disabled)",
	);
}

/**
 * Watches the page after the pane opens (see the file's head): a shown running terminal's field gets the focus. With
 * `replaced` (which ended terminals a new one may take the place of) one is started where none runs, once that can be
 * pressed: New is disabled while where the session works loads.
 */
export function focusTerminal(replaced?: (terminal: string) => boolean): void {
	const start = performance.now();
	let pressed = replaced === undefined;
	let settleUntil: number | undefined;
	const step = () => {
		const now = performance.now();
		const field = shown(FIELD);
		if (field !== undefined) {
			if (document.activeElement !== field) field.focus({ preventScroll: true });
			settleUntil ??= now + SETTLE_MS;
		} else if (!pressed && replaced !== undefined) {
			const button = starter(replaced);
			if (button !== undefined && button.getAttribute("aria-busy") !== "true") {
				button.click();
				pressed = true;
			}
		}
		if (now < (settleUntil ?? start + WAIT_MS)) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}
