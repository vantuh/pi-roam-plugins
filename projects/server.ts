// The projects on the server: the lists the sidebar and the dashboard read.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { AllProjects, AllSessions } from "./selections.ts";

export default defineFacet((host) => {
	serveSelections(host, [AllProjects, AllSessions]);
});
