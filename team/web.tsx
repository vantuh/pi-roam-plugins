// The team on the page: its view (tasks, memory, how work lands), the forms of its two questions, the sidebar's group of
// the project's other sessions (`sidebar/rail.tsx`), and each Main named for the projects dashboard (`sidebar/mains.tsx`).

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { GroupIcon, pageHold, Recommended, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { RailRowView, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { askingRail } from "../projects/asking.tsx";
import { useWaiting } from "../projects/waiting.ts";
import { wrapPart } from "../projects/wrap.tsx";
import { NoteEntry, TeamKind, TeamView } from "./contract.ts";
import { messages } from "./messages.ts";
import { LandForm, MrForm } from "./page/questions.tsx";
import { TeamScreen } from "./page/screen.tsx";
import styles from "./page/team.module.css";
import { teamPlugin } from "./plugin.ts";
import { LandRequest, MrRequest } from "./requests.ts";
import { MainsHold } from "./sidebar/mains.tsx";
import { Rail, Row } from "./sidebar/rail.tsx";

export default defineFacet((host, self) => {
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
	// The first by name goes first, or both replace the view for a moment (`../projects/web.tsx`).
	wrapPart(host, teamPlugin.id("asking"), RailView, askingRail(useWaiting));
	wrapPart(host, teamPlugin.id("rail"), RailView, Rail);
	wrapPart(host, teamPlugin.id("row"), RailRowView, Row);
	pageHold(self, MainsHold);
	entryRenderer(self, NoteEntry, NoNote);
	self.contribute(Translations, messages.translations);
});

/** A note to the model, in the chat: nothing. Without a renderer Pi Roam draws an empty message by "Someone". */
function NoNote() {
	return <span className={styles.noNote} hidden />;
}
