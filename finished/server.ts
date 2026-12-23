// Finished runs on the server: the Selection of working sessions the page follows.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { WorkingSessions } from "./working.ts";

export default defineFacet((host) => {
	serveSelections(host, [WorkingSessions]);
});
