// Names each team's Main as its project's main session (`../projects/mains.ts`), for the page's life: the projects
// dashboard, which shows no sidebar, opens it. The teams are held once with the sidebar's (`useTeams`).

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { MainSession } from "../projects/mains.ts";
import { useTeams } from "./rail.tsx";

export function MainsHold() {
	return [...useTeams()].map(([project, { main }]) => <Named key={project} main={main} project={project} />);
}

function Named({ project, main }: { readonly project: WorkspaceId; readonly main: string | null }) {
	const [, name] = usePageSlot(MainSession, project);
	useEffect(() => {
		name(main);
		return () => name(null);
	}, [name, main]);
	return null;
}
