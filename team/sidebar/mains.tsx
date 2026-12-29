// Tells two other plugins who each project's Main is, for as long as the page is open. The projects dashboard opens
// Main with it, as it shows no sidebar (`../../projects/mains.ts`), and the kanban board gives it cards
// (`../../kanban/takers.web.ts`). It draws nothing. The teams are read once for this and the sidebar together
// (`useTeams`).

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { TakerSlot } from "../../kanban/takers.web.ts";
import { MainSession } from "../../projects/mains.ts";
import { MAIN_NAME } from "../contract.ts";
import { useTeams } from "./teams.ts";

export function MainsAnnounced() {
	return [...useTeams()].map(([project, { main, canOpenMain }]) => (
		<MainAnnounced key={project} main={main} project={project} canOpenMain={canOpenMain} />
	));
}

function MainAnnounced({
	project,
	main,
	canOpenMain,
}: {
	readonly project: WorkspaceId;
	readonly main: string | null;
	readonly canOpenMain: boolean;
}) {
	const [, setMainSession] = usePageSlot(MainSession, project);
	const [, setCardTaker] = usePageSlot(TakerSlot, project);
	useEffect(() => {
		setMainSession(main);
		return () => setMainSession(null);
	}, [setMainSession, main]);
	useEffect(() => {
		setCardTaker(canOpenMain ? { name: MAIN_NAME, session: main } : null);
		return () => setCardTaker(null);
	}, [setCardTaker, canOpenMain, main]);
	return null;
}
