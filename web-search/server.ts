// The web tools kind on the server: its switches, a value per thing, served by the harness's helper.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { WEB_SWITCHES, WebToolsKind } from "./contract.ts";
import { webSearchPlugin } from "./plugin.ts";

/** The web tools' switches, a value per thing. */
const WebSwitches = webSearchPlugin.thingValue(WebToolsKind, "switches", switchesValue(WEB_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, WebToolsKind, WEB_SWITCHES, WebSwitches);
});
