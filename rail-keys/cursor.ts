// The sidebar's sessions cursor, on the page's DOM: pi.coding gives its rail no keyboard moves and no API for its rows,
// so this reads its marks (`data-coding-rail-scroll`, `data-coding-row`, `data-coding-item-of`,
// `data-coding-pinned-item`, `aria-current`, `data-coding-session`, `data-composer-field`). A change of them in Pi Roam
// leaves the command doing nothing, nothing worse.
//
// Up and Down move the focus to the previous or next session row and open it (a click on its link, as a press would,
// shortly after the last move, so holding a key doesn't open every session on the way); the focus stays on the row,
// taken back from the session view if it grabs it while it opens. Home and End: the first and last. Enter: the shown
// session's composer. Escape: where the focus was before it came to the sidebar.

/** How long after the last move the row opens. */
const OPEN_DELAY_MS = 120;
/** How long the cursor keeps the focus against the view it opened. */
const HOLD_MS = 2000;
/** How long the composer may take to show. */
const WAIT_MS = 1500;

const RAIL = "[data-coding-rail-scroll]";
/** Not where a person came from: the whole sidebar, with the buttons around the rail, its drawer on a phone, a dialog. */
const PASSING = '[data-coding-sidebar], [role="dialog"]';
/** A session's row, or a subagent's (`../team` marks it `<session>:<conversation>`). */
const ROW = "a[data-coding-row], a[data-vantuh-helper]";

const idOf = (link: Element) =>
	link.getAttribute("data-coding-row") ?? link.getAttribute("data-vantuh-helper") ?? undefined;

function shown(element: Element): boolean {
	return element.getClientRects().length > 0;
}

/** The rail shown now (the desktop's sidebar or the phone's drawer). */
function rail(): HTMLElement | undefined {
	return [...document.querySelectorAll<HTMLElement>(RAIL)].find(shown);
}

/** Whether `link` is a session's row: one of Pinned, or an item of a level marked a session's; or a subagent's. */
function isSession(link: Element): boolean {
	if (link.hasAttribute("data-vantuh-helper")) return true;
	const item = link.closest("[data-coding-item], [data-coding-pinned-item]");
	if (item === null) return false;
	return item.hasAttribute("data-coding-pinned-item") || item.getAttribute("data-coding-item-of") === "session";
}

/** The shown rail's session rows, top to bottom. */
function sessionLinks(): HTMLAnchorElement[] {
	const root = rail();
	if (root === undefined) return [];
	return [...root.querySelectorAll<HTMLAnchorElement>(ROW)].filter((link) => isSession(link) && shown(link));
}

/** The row's session id, if `element` is a session row of the shown rail. */
function rowOf(element: Element | null): HTMLAnchorElement | undefined {
	if (!(element instanceof HTMLAnchorElement) || !element.matches(ROW) || !isSession(element)) return undefined;
	return element.closest(RAIL) === rail() ? element : undefined;
}

export type Cursor = {
	/** The command: the focus on the current session's row (else the first). */
	readonly start: () => void;
	/** Stops listening. */
	readonly dispose: () => void;
};

export function cursor(): Cursor {
	// What had the focus last, but for what is only passed on the way (`PASSING`), for Escape.
	let back: HTMLElement | undefined;
	// The row the cursor is on and until when it keeps the focus.
	let at: string | undefined;
	let holdUntil = 0;
	let opening: ReturnType<typeof setTimeout> | undefined;
	// The next look for a composer that isn't there yet.
	let looking = 0;

	const find = (id: string) => sessionLinks().find((link) => idOf(link) === id);

	const release = () => {
		holdUntil = 0;
		if (opening !== undefined) clearTimeout(opening);
		opening = undefined;
		cancelAnimationFrame(looking);
	};

	const put = (link: HTMLAnchorElement) => {
		at = idOf(link);
		link.focus({ preventScroll: true });
		link.scrollIntoView({ block: "nearest" });
	};

	const openNow = () => {
		if (opening !== undefined) clearTimeout(opening);
		opening = undefined;
		const link = at === undefined ? undefined : find(at);
		if (link === undefined || link.getAttribute("aria-current") === "page") return;
		holdUntil = performance.now() + HOLD_MS;
		link.click();
	};

	const move = (to: HTMLAnchorElement) => {
		release();
		put(to);
		holdUntil = performance.now() + HOLD_MS;
		opening = setTimeout(openNow, OPEN_DELAY_MS);
	};

	const toComposer = (id: string) => {
		const [session = "", helper] = id.split(":");
		const pane = helper === undefined ? "" : `[data-subagents-pane="${CSS.escape(helper)}"] `;
		const until = performance.now() + WAIT_MS;
		const step = () => {
			const field = document.querySelector<HTMLElement>(
				`[data-coding-session="${CSS.escape(session)}"] ${pane}:is([data-composer-field] textarea, [data-composer-field] [contenteditable])`,
			);
			if (field !== null && shown(field)) {
				field.focus();
				return;
			}
			if (performance.now() < until) looking = requestAnimationFrame(step);
		};
		step();
	};

	const onKey = (event: KeyboardEvent) => {
		const here = rowOf(document.activeElement);
		if (here === undefined) return;
		if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
			release();
			return;
		}
		const links = sessionLinks();
		const index = links.indexOf(here);
		let handled = true;
		switch (event.key) {
			case "ArrowDown": {
				const next = links[index + 1];
				if (next !== undefined) move(next);
				break;
			}
			case "ArrowUp": {
				const previous = links[index - 1];
				if (previous !== undefined) move(previous);
				break;
			}
			case "Home": {
				const first = links[0];
				if (first !== undefined && first !== here) move(first);
				break;
			}
			case "End": {
				const last = links.at(-1);
				if (last !== undefined && last !== here) move(last);
				break;
			}
			case "Enter": {
				at = idOf(here);
				openNow();
				release();
				if (at !== undefined) toComposer(at);
				break;
			}
			case "Escape": {
				release();
				const to = back?.isConnected ? back : undefined;
				if (to !== undefined) to.focus();
				else if (at !== undefined) toComposer(at);
				break;
			}
			default:
				handled = false;
				release();
		}
		if (handled) {
			event.preventDefault();
			event.stopPropagation();
		}
	};

	// The opened session's view, or the command menu as it closes, taking the focus while the cursor holds it: give it
	// back to the row.
	const onFocus = (event: FocusEvent) => {
		if (event.target instanceof Element && event.target.closest(RAIL) !== null) return;
		if (performance.now() > holdUntil || at === undefined) {
			if (event.target instanceof HTMLElement && event.target.closest(PASSING) === null) back = event.target;
			return;
		}
		const id = at;
		requestAnimationFrame(() => {
			const link = find(id);
			if (link !== undefined && performance.now() <= holdUntil) link.focus({ preventScroll: true });
		});
	};

	// Any press with the pointer ends the hold and the wait for a composer.
	const onPointer = () => release();

	document.addEventListener("keydown", onKey, true);
	document.addEventListener("focusin", onFocus, true);
	document.addEventListener("pointerdown", onPointer, true);

	return {
		start: () => {
			const links = sessionLinks();
			const target = links.find((link) => link.getAttribute("aria-current") === "page") ?? links[0];
			if (target === undefined) return;
			release();
			put(target);
			holdUntil = performance.now() + HOLD_MS;
		},
		dispose: () => {
			release();
			document.removeEventListener("keydown", onKey, true);
			document.removeEventListener("focusin", onFocus, true);
			document.removeEventListener("pointerdown", onPointer, true);
		},
	};
}
