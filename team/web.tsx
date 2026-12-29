// The team on the page: its view (tasks, memory, how work lands) and the forms of its two questions.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { GroupIcon, Recommended, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { TeamKind, TeamView } from "./contract.ts";
import { messages } from "./messages.ts";
import { LandForm, MrForm } from "./questions.tsx";
import { LandRequest, MrRequest } from "./requests.ts";
import { TeamScreen } from "./screen.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, TeamKind, {
		title: messages.message("kindTitle"),
		icon: GroupIcon,
		views: [
			{
				id: TeamView,
				title: messages.message("view"),
				area: "main",
				component: TeamScreen,
				read: ["main", "settings", "tasks", "memory"],
			},
		],
	});
	self.contribute(Recommended, [{ place: Project, kinds: [TeamKind] }]);
	requestForm(self, LandRequest, LandForm, { keepDraft: true });
	requestForm(self, MrRequest, MrForm, { keepDraft: true });
	self.contribute(Translations, messages.translations);
});
