// Finished runs on the server: the Selection of sessions the page follows.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Sessions } from "./sessions.ts";

export default defineFacet((host) => {
	serveSelections(host, [Sessions]);
});
