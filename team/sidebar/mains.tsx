// Names each team's Main, for the page's life: as its project's main session (`../../projects/mains.ts`), which the projects
// dashboard opens as it shows no sidebar, and as the one who takes its board's cards (`../../kanban/takers.web.ts`). The teams
// are held once with the sidebar's (`useTeams`).

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { TakerSlot } from "../../kanban/takers.web.ts";
import { MainSession } from "../../projects/mains.ts";
import { MAIN_NAME } from "../contract.ts";
import { useTeams } from "./teams.ts";

export function MainsHold() {
	return [...useTeams()].map(([project, { main, use }]) => (
		<Named key={project} main={main} project={project} use={use} />
	));
}

function Named({
	project,
	main,
	use,
}: {
	readonly project: WorkspaceId;
	readonly main: string | null;
	readonly use: boolean;
}) {
	const [, name] = usePageSlot(MainSession, project);
	const [, take] = usePageSlot(TakerSlot, project);
	useEffect(() => {
		name(main);
		return () => name(null);
	}, [name, main]);
	useEffect(() => {
		take(use ? { name: MAIN_NAME, session: main } : null);
		return () => take(null);
	}, [take, use, main]);
	return null;
}
