// Making the session of a task's coordinator: in the task's worktree, and on the model the settings name.

import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { teamPlugin } from "../plugin.ts";
import type { TaskRow, TeamRow } from "../store/tables.ts";
import type { Root } from "./sessions.ts";

export async function makeCoordinatorSession(team: TeamRow, { project, worktree }: TaskRow, name: string, root: Root) {
	// The session works on this device. Pi Roam has exactly one thing that stands for the device, and its id serves as
	// the machine's.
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
