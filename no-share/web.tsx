// The session dock's Share chip replaced by nothing (`SessionHere`, the coding app's token), so the dock's line and the
// room the transcript keeps for it go with it, by the coding app's own rules. The other controls have no such token:
// the stylesheet hides them (loaded for its side effect; the page's CSP refuses inline styles).

import { defineFacet, SessionElevations, type SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { SessionHere } from "@earendil-works/pi-roam/v1/web/coding";
import { wrapPart } from "../projects/wrap.tsx";
import { noSharePlugin } from "./plugin.ts";
import "./no-share.module.css";

export default defineFacet((host) => {
	wrapPart(host, noSharePlugin.id("chip"), SessionHere, NoChip);
});

const ELEVATIONS = ["elevations"] as const;

/**
 * No chip. The coding app shows the dock's line only for the chip (`data-coding-here`) or the subagents' bar, and the
 * button of the agents' temporary Admin stands in that line: while they hold any, an empty mark keeps the line.
 */
function NoChip({ session }: { readonly session: SessionId }) {
	const held = useHeld(SessionElevations, { workspace: session }, ELEVATIONS);
	const elevated = held.kind === "ready" && held.held.data.elevations.rows.length > 0;
	return elevated ? <span data-coding-here="" hidden /> : null;
}
