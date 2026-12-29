// Tells the projects plugin which sessions are silent, those of the tasks that are over, for as long as the page is open
// (`../../projects/silent.ts`): there too only a question in one of them counts. It draws nothing.

import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo } from "react";
import { SilentSessions } from "../../projects/silent.ts";
import { overSessions, useTeams } from "./teams.ts";

export function SilentAnnounced() {
	const teams = useTeams();
	const over = useMemo(() => overSessions(teams), [teams]);
	const [, setSilent] = usePageSlot(SilentSessions);
	useEffect(() => {
		setSilent([...over]);
		return () => setSilent([]);
	}, [setSilent, over]);
	return null;
}
