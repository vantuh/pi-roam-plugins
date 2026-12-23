// Terminals, Steps and Changes open as a tab of the transcript's group (the area's whole width), not in a split beside or
// under it. The coding app places a side entry by its plugin's `placement` (the terminals `below`, the others beside),
// and offers no setting, so this follows the session's area as the app stores it (its page slot `pi.coding.area`) and
// moves a view of those entries that newly appeared in another group into the transcript's, active. Only new views: one
// the person moves out afterwards stays where they put it, and what was open before this mounted is left alone.
//
// The slot is the coding app's own, read through a declaration of the same name and version: the session frame reads
// it first (it draws this), so this declaration's `parse` is never the one that reads a record back; it passes the
// record through as it is all the same. A change of the slot in Pi Roam (another version, another name) leaves the
// panes placed as the app places them, nothing worse.
//
// A moved Terminals pane is drawn anew in its new group, which leaves the focus where it was (the composer): the
// terminal's field (pi.terminals' `data-terminal-input`) gets it back once shown, and keeps it a moment while the redraw
// settles (`focusMovedTerminal`).

import { plugin, type StoredSlotValue, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { applyPaneEdit, groupOf, type PaneId, type PaneNode, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useRef } from "react";

/** The Terminals pane's id. */
const TERMINALS = "side:pi.terminals.pane" as PaneId;

/** The panes moved: a side entry with one tab is `side:<part>`. */
const AS_TABS = new Set([TERMINALS, "side:pi.transcript.steps", "side:pi.vcs.changes"]);

/** The transcript's pane id. */
const TRANSCRIPT = "transcript" as PaneId;

/** What this reads of an area: its tree; the rest passes through as the app stored it. */
type Area = { readonly [key: string]: StoredSlotValue };

const FRESH: Area = {
	tree: { kind: "group", paneGroup: "g1", tabs: ["transcript"], active: "transcript", pending: null },
	views: {},
	lastThing: null,
	unseen: [],
	recent: [],
};

/** The coding app's names on the page: its slot is `pi.coding.area`. */
const coding = plugin("pi.coding");

const Areas = coding.pageSlot<Area>("area", {
	initial: FRESH,
	stored: {
		version: 1,
		parse: (value: unknown) =>
			typeof value === "object" && value !== null && "tree" in value ? (value as Area) : undefined,
	},
});

/** `tree` with each of `panes` that `AS_TABS` names moved, active, into the transcript's group. */
function asTabs(tree: PaneNode, panes: readonly PaneId[]): PaneNode {
	let next = tree;
	for (const pane of panes) {
		const target = groupOf(next, TRANSCRIPT);
		if (!AS_TABS.has(pane) || target === undefined || groupOf(next, pane)?.paneGroup === target.paneGroup) continue;
		next = applyPaneEdit(next, { kind: "move", pane, paneGroup: target.paneGroup, before: null });
	}
	return next;
}

/** Follows session `session`'s area and moves the new views (see the file's head). */
export function useAsTabs(session: string): void {
	const [area, setArea] = usePageSlot(Areas, session);
	const seen = useRef<{ session: string; panes: ReadonlySet<PaneId> } | undefined>(undefined);
	useEffect(() => {
		const tree = area.tree as unknown as PaneNode;
		const panes = panesOf(tree);
		const before = seen.current;
		seen.current = { session, panes: new Set(panes) };
		if (before === undefined || before.session !== session) return;
		const fresh = panes.filter((pane) => !before.panes.has(pane));
		if (fresh.length === 0 || asTabs(tree, fresh) === tree) return;
		setArea((now) => {
			const moved = asTabs(now.tree as unknown as PaneNode, fresh);
			return { ...now, tree: moved as unknown as StoredSlotValue };
		});
		// The moved terminal is drawn anew in its new group, and the focus stays behind: put it in its field.
		if (fresh.includes(TERMINALS)) focusMovedTerminal();
	}, [area, session, setArea]);
}

/** How long a moved terminal may take to show its field, and how long the focus is held there once it has. */
const FIELD_WAIT_MS = 2000;
const SETTLE_MS = 600;

/** A running terminal's field in a shown Terminals pane (the last if several areas show one). */
const FIELD = '[data-terminals-pane] [data-terminal]:not([data-terminal-state="ended"]) [data-terminal-input]';

/** Focuses the moved terminal's field once it shows, and again while the redraw takes it away (see the file's head). */
function focusMovedTerminal(): void {
	const start = performance.now();
	let settleUntil: number | undefined;
	const step = () => {
		const now = performance.now();
		const field = [...document.querySelectorAll<HTMLElement>(FIELD)].findLast(
			(each) => each.getClientRects().length > 0,
		);
		if (field !== undefined) {
			if (document.activeElement !== field) field.focus({ preventScroll: true });
			settleUntil ??= now + SETTLE_MS;
		}
		if (now < (settleUntil ?? start + FIELD_WAIT_MS)) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}
