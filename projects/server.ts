// The projects on the server: the lists of projects and sessions the rail and the dashboard read.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { AllProjects, AllSessions } from "./colors.ts";

export default defineFacet((host) => {
	serveSelections(host, [AllProjects, AllSessions]);
});
