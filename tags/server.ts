// The tags on the server: their marks, the Selections the rail's Tags section lists, and the names' preference.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { COLORS, TagMarks, TagNames, TagSessions } from "./tags.ts";

export default defineFacet((host, self) => {
	serveMarks(
		host,
		COLORS.map((color) => TagMarks[color]),
	);
	serveSelections(
		host,
		COLORS.map((color) => TagSessions[color]),
	);
	self.contribute(Preferences, [TagNames]);
});
