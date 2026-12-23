// The tags, shared by the server (serves the marks, the Selections and the preference) and the page. A mark holds a
// flag, a number or a text, never a list, and a Selection keeps rows by one mark's value: so the tags are a fixed set of
// colours, each a person's own flag mark on a session with the Selection of the sessions carrying it, and the person
// names them (`TagNames`, a preference following them to every browser).

import { bool, marked, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { tagsPlugin } from "./plugin.ts";

/** The tags' colours, in the order menus list them. */
export const COLORS = ["red", "peach", "yellow", "green", "teal", "blue", "mauve", "pink"] as const;

export type Color = (typeof COLORS)[number];

/** Whether the person put tag `color` on a session (`vantuh.tags.<color>`); the fallback `false` is stored as none. */
export const TagMarks = Object.fromEntries(COLORS.map((color) => [color, tagsPlugin.mark(color, bool(), false)])) as {
	readonly [C in Color]: ReturnType<typeof tagsPlugin.mark<ReturnType<typeof bool>>>;
};

/** The sessions anywhere below a workspace carrying tag `color`, the newest activity first. */
export const TagSessions = Object.fromEntries(
	COLORS.map((color) => [
		color,
		tagsPlugin.selection(`${color}-sessions`, {
			kinds: [SessionWorkspace],
			depth: "below",
			where: marked(TagMarks[color], true),
			sort: [{ by: "touchedAt", dir: "desc" }],
		}),
	]),
) as { readonly [C in Color]: ReturnType<typeof tagsPlugin.selection> };

/** A tag's name as the person gave it: one line, at most 24 characters. */
const TagName = str({ min: 1, max: 24, pattern: "^[^\\n\\r]+$" });

/** The names the person gave the tags; a colour left out is called by its colour. */
export const TagNames = tagsPlugin.preference("names", {
	version: 1,
	schema: obj(
		Object.fromEntries(COLORS.map((color) => [color, opt(TagName)])) as {
			[C in Color]: ReturnType<typeof opt<typeof TagName>>;
		},
	),
	default: {},
});
