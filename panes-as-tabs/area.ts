// A session's area as the coding app stores it: its page slot `pi.coding.area`, through a declaration of the same name
// and version. Used by `../team` too. Under another name in Pi Roam, what is written here goes unread and the app places
// its panes by itself. **Another version has to be followed here at once:** of two versions of a slot the page keeps the
// one declared last, so an old one here would stop the app from keeping any session's tabs and splits.

import { plugin, type StoredSlotValue } from "@earendil-works/pi-roam/v1/web";
import { groupOf, type PaneId, parsePaneTree } from "@earendil-works/pi-roam/v1/web/layout";

/** The transcript's pane id. */
export const TRANSCRIPT = "transcript" as PaneId;

/** What our plugins read of an area: its tree and its views; the rest passes through as the app stored it. */
export type Area = { readonly [key: string]: StoredSlotValue };

const FRESH: Area = {
	tree: { kind: "group", paneGroup: "g1", tabs: ["transcript"], active: "transcript", pending: null },
	views: {},
	lastThing: null,
	unseen: [],
	recent: [],
};

export const Areas = plugin("pi.coding").pageSlot<Area>("area", {
	initial: FRESH,
	stored: { version: 1, parse: areaOf },
});

/** A stored record as an area. Whoever reads it first on a page reads it for the coding app too: no transcript, no area. */
function areaOf(value: unknown): Area | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { tree, views, unseen, recent } = value as Record<string, unknown>;
	const parsed = parsePaneTree(tree);
	if (parsed === undefined || groupOf(parsed, TRANSCRIPT) === undefined) return undefined;
	if (typeof views !== "object" || views === null) return undefined;
	return {
		...FRESH,
		...(value as Area),
		tree: parsed as unknown as StoredSlotValue,
		unseen: Array.isArray(unseen) ? unseen : [],
		recent: Array.isArray(recent) ? recent : [],
	};
}
