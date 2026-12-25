// The projects on the server: the colour mark and the dashboard's lists of projects and sessions.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { AllProjects, AllSessions, ColorMark } from "./colors.ts";

export default defineFacet((host) => {
	serveMarks(host, [ColorMark]);
	serveSelections(host, [AllProjects, AllSessions]);
});
