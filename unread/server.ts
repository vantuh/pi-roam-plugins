// The Selection of sessions the page follows.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { NewestSessions } from "./sessions.ts";

export default defineFacet((host) => {
	serveSelections(host, [NewestSessions]);
});
