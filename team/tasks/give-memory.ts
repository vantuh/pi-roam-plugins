// Has a team's project get its memory (`../../memory`), with the notes that the team kept itself until that was a plugin
// of its own.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { GivenMemory } from "../../memory/keepers.ts";
import type { TeamRow } from "../store/tables.ts";
import type { JobContext } from "./job.ts";

/**
 * The job for a team, once each time the plugin starts. Cut off anywhere, it can run again: a note the memory has already
 * stays. Once done it is not done again, so a memory that somebody deletes stays deleted.
 */
export async function giveMemory({ store, root }: JobContext, { team, project }: TeamRow): Promise<void> {
	const notes = await store.notesToMove({ team }, root);
	if (notes === null) return;
	await (await root.get(GivenMemory, {})).give({ project, notes }, root);
	const upTo = Math.max(0, ...notes.map(({ updated }) => updated)) as EpochMs;
	await store.notesMoved({ team, upTo }, root);
}
