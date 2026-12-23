// After the Terminals pane opens: a new terminal where it has none or shows one that ended (its Start again: a new
// terminal in its place, the ended one removed), and the focus in the shown terminal's field, so keys go to its program
// at once. The terminals plugin keeps its list and its field to itself, so this reads its
// marks on the page (`data-terminals-pane`, `data-terminals-empty`, `data-terminals-new`, `data-terminal-state`,
// `data-terminals-again`, `data-terminal-input`): a
// change of them in Pi Roam leaves the pane as it opens on its own, nothing worse.
//
// Why the focus needs a hand: the pane focuses its field when its body takes the focus, but a pane drawn anew right
// after it opened (moved into the transcript's group by vantuh.panes-as-tabs) leaves the focus where it was (the
// composer). So the watch goes on a moment after the field is focused, and focuses it again while something else took
// it.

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

/** The empty pane's New terminal, or an ended terminal's Start again, enabled. */
const START = [
	"[data-terminals-empty] button[data-terminals-new]:not(:disabled)",
	"[data-terminals-pane] button[data-terminals-again]:not(:disabled)",
].join(", ");

/**
 * Watches the page after the pane opens (see the file's head): `pressNew`, the empty state's New terminal or an ended
 * terminal's Start again is pressed once it is enabled (New is disabled while where the session works loads); a shown
 * running terminal's field gets the focus.
 */
export function focusTerminal(options: { readonly pressNew: boolean }): void {
	const start = performance.now();
	let pressed = !options.pressNew;
	let settleUntil: number | undefined;
	const step = () => {
		const now = performance.now();
		const field = shown(FIELD);
		if (field !== undefined) {
			if (document.activeElement !== field) field.focus({ preventScroll: true });
			settleUntil ??= now + SETTLE_MS;
		} else if (!pressed) {
			const button = shown(START);
			if (button !== undefined && button.getAttribute("aria-busy") !== "true") {
				button.click();
				pressed = true;
			}
		}
		const until = settleUntil ?? start + WAIT_MS;
		if (now < until) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}
