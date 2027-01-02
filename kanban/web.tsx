// The board's kind on the page: its view (`board/board.tsx`), its tasks' links, and where a new one is offered.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Recommended, thingPage, ViewAgendaIcon } from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { guarded, Stopped } from "../projects/wrap.tsx";
import { BoardScreen } from "./board/board.tsx";
import { BOARD_READ } from "./board/held.ts";
import { BoardKind, BoardView } from "./contract.ts";
import { messages } from "./messages.ts";
import { TaskRoute } from "./task/task-route.ts";

export default defineFacet((_host, self) => {
	thingPage(self, BoardKind, {
		title: messages.message("kindTitle"),
		icon: ViewAgendaIcon,
		views: [
			{
				id: BoardView,
				title: messages.message("view"),
				area: "main",
				component: GuardedBoard,
				route: TaskRoute,
				read: BOARD_READ,
				keepMounted: true,
			},
		],
	});
	thingMention(self, BoardKind, { title: messages.message("kindTitle"), icon: ViewAgendaIcon });
	// "+ New" in a project offers a board under Recommended here.
	self.contribute(Recommended, [{ place: Project, kinds: [BoardKind] }]);
	self.contribute(Translations, messages.translations);
});

/** What the page gets: a board that throws would take the whole Coding app along. */
const GuardedBoard = guarded("kanban: board", BoardScreen, Stopped);
