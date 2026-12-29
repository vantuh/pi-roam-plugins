// What the jobs of `engine.ts` share: what each is given, how it reads its task's row anew, and how it keeps every other
// run out of a repository while it works there.

import { processLock } from "@earendil-works/pi-roam/v1/server";
import { commonOf } from "../landing/git.ts";
import { teamPlugin } from "../plugin.ts";
import type { Host, Root } from "../sessions/sessions.ts";
import type { Store } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";

export const MANY = 1_000;

export type At = { readonly store: Store; readonly host: Host; readonly root: Root };

export const taskOf = async ({ store, root }: At, task: string): Promise<TaskRow | undefined> =>
	(await store.tasks.one.page({ task: task as TaskRow["task"] }, 1, root)).items[0];

/** Runs `fn` as the only one that does `what` in the repository at `folder`: another project, or a run a reload cut off, may use the same one. */
export async function withRepository<T>(
	what: string,
	folder: string,
	root: Root,
	fn: (common: string) => Promise<T>,
): Promise<T> {
	const common = await commonOf(folder);
	if (common === "") throw new Error(`${folder} is no git repository`);
	const lock = await processLock(`${teamPlugin.name}:${what}:${common}`, root);
	try {
		return await fn(common);
	} finally {
		await lock.release();
	}
}
