// Makes the session of a task's coordinator, in the task's worktree and on the model the settings name.

import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { teamPlugin } from "../plugin.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import type { Root } from "./sessions.ts";

export async function makeCoordinator(team: TeamRow, { project, worktree }: TaskRow, name: string, root: Root) {
	// This device's one thing implements the machine interface.
	const machine = (await root.get(OneThing, { kind: ThisDevice.name })).thing.value as string as MachineId;
	const model = team.settings.models.coordinator;
	const input = {
		location: { kind: "folder", location: { machine, folder: worktree } },
		...(model && { model }),
	} as const;
	const by = { kind: "plugin", plugin: teamPlugin.name } as const;
	const things = await root.get(Things, {});
	return (await makeWorkspace(things, SessionWorkspace, { workspace: project, name, input, by }, root)).workspace;
}
