// Making Main's session, only once. Pi Roam can't be told to make a session only once, so it is first made under a name
// that only this team has. If a crash comes before it is stored, the next try finds it by that name.

import { type PersonId, reportError, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, processLock, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { MAIN_NAME, type TeamId } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { TeamStore } from "../store/store.ts";
import { NO_SESSION } from "../store/tables.ts";
import { type Root, rename, sessionNamed, setArchived } from "./sessions.ts";

/** Main's session. If it is archived it is brought back, and if there is none it is made for `person`. */
export async function ensureMain(team: TeamId, person: PersonId, root: Root): Promise<SessionId> {
	const lock = await processLock(`${teamPlugin.name}:main:${team}`, root);
	try {
		const store = await root.get(TeamStore, {});
		const [row] = (await store.teams.one.page({ team }, 1, root)).items;
		if (row === undefined) throw new Error(`team: no team ${team}`);
		const { project, settings } = row;
		if (row.main !== NO_SESSION) {
			await setArchived(project, row.main, false, root).catch((error) =>
				reportError("team: bringing Main back from the archive", error, root),
			);
			return row.main;
		}
		const temporaryName = `Main ${team}`;
		const { main: model } = settings.models;
		const workspace =
			(await sessionNamed(project, temporaryName, root)) ??
			(
				await makeWorkspace(
					await root.get(Things, {}),
					SessionWorkspace,
					{
						workspace: project,
						name: temporaryName,
						input: model ? { model } : {},
						by: { kind: "person", person },
					},
					root,
				)
			).workspace;
		const main = sessionOf(workspace);
		await store.setMain({ team, main }, root);
		await rename(main, MAIN_NAME, root);
		return main;
	} finally {
		await lock.release();
	}
}
