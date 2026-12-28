// The page: the rail and its rows drawn around the coding app's own (`rail.tsx`).

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { RailRowView, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "./messages.ts";
import { attentionPlugin } from "./plugin.ts";
import { Rail, Row } from "./rail.tsx";
import { wrapPart } from "./wrap.tsx";

export default defineFacet((host, self) => {
	self.contribute(Translations, messages.translations);
	wrapPart(host, attentionPlugin.id("rail"), RailView, Rail);
	wrapPart(host, attentionPlugin.id("row"), RailRowView, Row);
});
