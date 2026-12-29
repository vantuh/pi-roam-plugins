// The teams the sidebar knows: each one the person may read, with its Main and its tasks.

import { idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeldEach, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { useWhole } from "../../projects/whole.ts";
import { AllTeams, FINAL_STATES, type Task, TeamKind } from "../contract.ts";

/** By the project of each team: who its Main is, its tasks, and whether the person may open Main. */
export type Teams = ReadonlyMap<WorkspaceId, SidebarTeam>;

export type SidebarTask = Pick<Task, "task" | "title" | "session" | "state" | "stopped" | "card">;

type SidebarTeam = {
	readonly main: string | null;
	readonly tasks: readonly SidebarTask[];
	readonly canOpenMain: boolean;
};

/** Reads all teams the person may read. A project whose team isn't among them keeps Pi Roam's own list. */
export function useTeams(): Teams {
	const list = useWhole(useSelection(AllTeams, { workspace: PI_WORKSPACE, screen: "pi.page" }));
	const rows = list.kind === "ready" ? list.rows : undefined;
	const teamThings = useMemo(
		() =>
			(rows ?? []).flatMap(({ kind, parent, row }) => {
				const thing = idOf(TeamKind, { kind, thing: row });
				return thing === undefined ? [] : [{ workspace: parent, thing }];
			}),
		[rows],
	);
	const holds = useHeldEach(TeamKind.contract, teamThings, ["main", "tasks"]);
	return useMemo(() => {
		const teams = new Map<WorkspaceId, SidebarTeam>();
		for (const [index, { workspace }] of teamThings.entries()) {
			const hold = holds[index];
			if (hold?.kind !== "ready") continue;
			const { main, tasks } = hold.held.data;
			teams.set(workspace, { main, tasks: tasks.rows, canOpenMain: hold.held.can.use !== undefined });
		}
		return teams;
	}, [teamThings, holds]);
}

/** The sessions of the tasks that are over, in all teams. */
export function overSessions(teams: Teams): ReadonlySet<WorkspaceId> {
	const over = [...teams.values()].flatMap(({ tasks }) => tasks.filter(({ state }) => FINAL_STATES.includes(state)));
	return new Set(over.map(({ session }) => session as WorkspaceId));
}
