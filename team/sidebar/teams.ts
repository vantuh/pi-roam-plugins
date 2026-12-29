// The teams the sidebar knows: every one the person may read, with its Main and its tasks, by its project.

import { idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeldEach, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { useWhole } from "../../projects/whole.ts";
import { AllTeams, type Task, TeamKind } from "../contract.ts";

/** Whose sessions are a team's own, by the team's project, and whether the person may open its Main. */
export type Teams = ReadonlyMap<
	WorkspaceId,
	{
		readonly main: string | null;
		readonly tasks: readonly Pick<Task, "session" | "state">[];
		readonly use: boolean;
	}
>;

/** Every team the person may read; the project of any other keeps Pi Roam's own list. */
export function useTeams(): Teams {
	const list = useWhole(useSelection(AllTeams, { workspace: PI_WORKSPACE, screen: "pi.page" }));
	const rows = list.kind === "ready" ? list.rows : undefined;
	const asked = useMemo(
		() =>
			(rows ?? []).flatMap(({ kind, parent, row }) => {
				const thing = idOf(TeamKind, { kind, thing: row });
				return thing === undefined ? [] : [{ workspace: parent, thing }];
			}),
		[rows],
	);
	const holds = useHeldEach(TeamKind.contract, asked, ["main", "tasks"]);
	return useMemo(() => {
		const teams = new Map();
		for (const [at, { workspace }] of asked.entries()) {
			const hold = holds[at];
			if (hold?.kind !== "ready") continue;
			const { main, tasks } = hold.held.data;
			teams.set(workspace, { main, tasks: tasks.rows, use: hold.held.can.use !== undefined });
		}
		return teams;
	}, [asked, holds]);
}
