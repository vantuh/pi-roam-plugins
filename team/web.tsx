// The page's way in: Pi Roam loads this file in the browser. It adds the Team page, the forms of the two questions and
// the project's tree in the sidebar. It tells the projects plugin and the kanban board who each project's Main is, and the
// projects plugin which tasks are over.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { GroupIcon, pageHold, Recommended, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { RailRowView, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { askingRail } from "../projects/asking.tsx";
import { useWaiting } from "../projects/waiting.ts";
import { guarded, Stopped, wrapPart } from "../projects/wrap.tsx";
import { NoteEntry, TeamKind, TeamView } from "./contract.ts";
import { messages } from "./messages.ts";
import { LandForm, MergeRequestForm } from "./page/questions.tsx";
import { TeamScreen } from "./page/screen.tsx";
import styles from "./page/team.module.css";
import { teamPlugin } from "./plugin.ts";
import { LandQuestion, MergeRequestQuestion } from "./questions.ts";
import { MainsAnnounced } from "./sidebar/mains.tsx";
import { TeamRail, TeamRailRow } from "./sidebar/rail.tsx";
import { SilentAnnounced } from "./sidebar/silent.tsx";

const GuardedScreen = guarded("team: page", TeamScreen, Stopped);

export default defineFacet((host, self) => {
	thingPage(self, TeamKind, {
		title: messages.message("kindTitle"),
		icon: GroupIcon,
		views: [
			{
				id: TeamView,
				title: messages.message("view"),
				area: "main",
				component: GuardedScreen,
				read: ["main", "settings", "tasks", "memory"],
			},
		],
	});
	self.contribute(Recommended, [{ place: Project, kinds: [TeamKind] }]);
	requestForm(self, LandQuestion, guarded("team: question to merge", LandForm, Stopped), { keepDraft: true });
	requestForm(self, MergeRequestQuestion, guarded("team: question for a merge request", MergeRequestForm, Stopped), {
		keepDraft: true,
	});
	// These three draw around parts of Pi Roam's sidebar. The projects plugin does the same, and the plugin that is
	// first by name puts all of them in place: otherwise both would replace the sidebar for a moment
	// (`../projects/web.tsx`).
	wrapPart(host, teamPlugin.id("asking"), RailView, askingRail(useWaiting));
	wrapPart(host, teamPlugin.id("rail"), RailView, TeamRail);
	wrapPart(host, teamPlugin.id("row"), RailRowView, TeamRailRow);
	pageHold(self, MainsAnnounced);
	pageHold(self, SilentAnnounced);
	entryRenderer(self, NoteEntry, guarded("team: note", HiddenNote));
	self.contribute(Translations, messages.translations);
});

/**
 * Draws nothing in the chat for a note to the model. Without this, Pi Roam would show an empty message by "Someone".
 */
function HiddenNote() {
	return <span className={styles.noNote} hidden />;
}
