// What the jobs of `engine.ts` share: what each is given, how it reads its task from the store, and how it makes sure
// that nobody else does the same work in a repository.

import { processLock } from "@earendil-works/pi-roam/v1/server";
import { sharedGitFolderOf } from "../landing/git.ts";
import { teamPlugin } from "../plugin.ts";
import type { Host, Root } from "../sessions/sessions.ts";
import type { Store } from "../store/store.ts";
import type { TaskRow } from "../store/tables.ts";

/** The most rows read at once. With more tasks than that in one project, the oldest are not looked at any more. */
export const MAX_ROWS = 1_000;

/**
 * What a job works with (as a rule in a variable called `job`): the tables, Pi Roam's server, and the context in which
 * it acts as the server.
 */
export type JobContext = { readonly store: Store; readonly host: Host; readonly root: Root };

/**
 * The task as it is stored now. A job reads it again when it starts, as the look that started it may have read an older
 * state.
 */
export const readTask = async ({ store, root }: JobContext, task: string): Promise<TaskRow | undefined> =>
	(await store.tasks.one.page({ task: task as TaskRow["task"] }, 1, root)).items[0];

/**
 * Runs `fn` while nobody else does the same kind of work (`what`) in the repository at `folder`, and waits for its turn
 * if somebody does. That can be a second project with the same repository, or a job from before a reload that is still
 * ending. Different kinds of work don't wait for each other.
 * `fn` is given the repository's shared git folder (`sharedGitFolderOf`).
 */
export async function withRepository<T>(
	what: string,
	folder: string,
	root: Root,
	fn: (gitFolder: string) => Promise<T>,
): Promise<T> {
	const gitFolder = await sharedGitFolderOf(folder);
	if (gitFolder === "") throw new Error(`${folder} is no git repository`);
	// A lock of the operating system: other processes respect it too, and it is gone when this one dies.
	const lock = await processLock(`${teamPlugin.name}:${what}:${gitFolder}`, root);
	try {
		return await fn(gitFolder);
	} finally {
		await lock.release();
	}
}
