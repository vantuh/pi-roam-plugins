// The page: the rail and its rows drawn around the coding app's own (`rail.tsx`).

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { RailRowView, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { wrapPart } from "../projects/wrap.tsx";
import { attentionPlugin } from "./plugin.ts";
import { Rail, Row } from "./rail.tsx";

export default defineFacet((host) => {
	wrapPart(host, attentionPlugin.id("rail"), RailView, Rail);
	wrapPart(host, attentionPlugin.id("row"), RailRowView, Row);
});
