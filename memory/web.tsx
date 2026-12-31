// The page's way in: Pi Roam loads this file in the browser. It adds the memory's page, with its row in the sidebar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { NeurologyIcon, Recommended, thingPage } from "@earendil-works/pi-roam/v1/web";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { guarded, Stopped } from "../projects/wrap.tsx";
import { ChangesEntry, MemoryKind, MemoryView } from "./contract.ts";
import { HiddenNote } from "./hidden-note.tsx";
import { messages } from "./messages.ts";
import { MemoryScreen } from "./screen.tsx";

const GuardedScreen = guarded("memory: page", MemoryScreen, Stopped);

export default defineFacet((_host, self) => {
	thingPage(self, MemoryKind, {
		title: messages.message("kindTitle"),
		icon: NeurologyIcon,
		views: [
			{
				id: MemoryView,
				title: messages.message("view"),
				area: "main",
				component: GuardedScreen,
				read: ["notes", "keeper"],
			},
		],
	});
	self.contribute(Recommended, [{ place: Project, kinds: [MemoryKind] }]);
	entryRenderer(self, ChangesEntry, guarded("memory: note", HiddenNote));
	self.contribute(Translations, messages.translations);
});
