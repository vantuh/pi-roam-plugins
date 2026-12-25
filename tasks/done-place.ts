// Done tasks out of the way: a project's subproject named "Done" holds its done tasks, folded in the rail until opened.
// Whoever may set a task's status (Write: a person, or a session's agents through their session) moves it with that
// change: to `done`, into its project's "Done" (made when there is none); from `done` to another status, from "Done"
// back up to its project. The server moves it, as the server: only tasks, only between a project and its own "Done",
// as Pi's own archive of a session by its agents checks their right in the session and archives as the server. Nothing
// else moves: a task outside a project stays, and a failed move leaves the status changed and the task where it was.

import {
	type Caller,
	type Context,
	type Ctx,
	type PiRoamPrincipal,
	type Reference,
	reportError,
	ThingPlace,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import type { Status, TaskId } from "./contract.ts";

/** The subproject a project's done tasks go to, by its name. */
export const DONE_NAME = "Done";

function isDone(name: string): boolean {
	return name.trim().toLowerCase() === DONE_NAME.toLowerCase();
}

/** What a workspace is, held as the server: its kind, name and parent; `undefined` when it isn't there. */
function infoOf(ref: Reference<typeof Workspace>) {
	const info = ref.info.value;
	return info.present ? info : undefined;
}

/** The "Done" subproject right below `project`, read once as the server; `undefined`: none. */
async function doneBelow(project: Reference<typeof Workspace>, ctx: Ctx<PiRoamPrincipal>) {
	const stop = new AbortController();
	try {
		const watch = await project.children.watch(withAbortSignal(stop.signal, ctx));
		return watch.value.rows.find((row) => row.kind === Project.name && isDone(row.name))?.workspace;
	} finally {
		stop.abort();
	}
}

/**
 * Makes "Done" below `project`, working where the project's sessions do, made by `by` (a person is its Admin, as for
 * any project they make); `undefined` where the project's sessions work in no folder.
 */
async function makeDone(project: WorkspaceId, by: Caller, ctx: Ctx<PiRoamPrincipal>): Promise<WorkspaceId | undefined> {
	const { location } = await nearestDefaults(project, ctx);
	if (location === null || location.kind !== "folder") return undefined;
	const { machine, folder } = location.location;
	const input = { folder, machine };
	const things = await ctx.get(Things, {});
	const { workspace } = await makeWorkspace(
		things,
		Project,
		{ workspace: project, name: DONE_NAME, input, by: sourceOf(by) },
		ctx,
	);
	return workspace;
}

/** Who made "Done": the caller who set the status. */
function sourceOf(by: Caller) {
	return by.kind === "server" ? ({ kind: "system", as: "owner" } as const) : by;
}

/** Moves `thing` into `to` from `from`, as the server. */
async function move(thing: TaskId, from: WorkspaceId, to: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const there = withTicks(await ctx.get(Workspace, { workspace: to }), "move");
	if (there === undefined) throw new Error(`tasks: the server can't move into ${to}`);
	await there.moveThing({ thing, from }, ctx);
}

/**
 * Places task `thing` for its new `status` (see the file's head), as the server through `root` (the server's host's
 * root call); a failure is reported, never thrown: the status change stands. Run after the status call answered (its
 * caller's hold on the task may go with the move), on a context of its own.
 */
export async function placeTask(
	root: <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => Promise<T>,
	thing: TaskId,
	status: Status,
	by: Caller,
	report: Context,
): Promise<void> {
	try {
		await root(async (ctx) => {
			const at = (await ctx.get(ThingPlace, { thing })).workspace.value;
			if (at === "") return;
			const here = await ctx.get(Workspace, { workspace: at });
			const info = infoOf(here);
			if (info === undefined || info.kind !== Project.name) return;
			if (status === "done") {
				if (isDone(info.name)) return;
				const done = (await doneBelow(here, ctx)) ?? (await makeDone(at, by, ctx));
				if (done !== undefined) await move(thing, at, done, ctx);
				return;
			}
			if (!isDone(info.name) || info.parent === null) return;
			const parent = infoOf(await ctx.get(Workspace, { workspace: info.parent }));
			if (parent?.kind !== Project.name) return;
			await move(thing, at, info.parent, ctx);
		});
	} catch (error) {
		reportError(`tasks: placing task ${thing} for ${status}`, error, report);
	}
}
