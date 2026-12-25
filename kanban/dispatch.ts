// "Take into work": a task handed to a new session where its board lives. The session is made as the person who asked
// (their Make there decides, as + New would), so they are its maker; its first message is theirs, naming the board and
// the task, placed as the server through `SessionControl` (which admits only the server: the plugin took the person
// from their own signed-in call, never from the request). The task moves to In progress, linked to the session.

import {
	type Ctx,
	forbidden,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	ThingPlace,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { BoardId } from "./contract.ts";
import { messages } from "./messages.ts";
import type { KanbanStore } from "./store.ts";

/** The first message a task's session gets: the board and the task by id, and what to do with them. */
export function firstMessage(board: BoardId, task: string, title: string): string {
	return [
		`Take this task from the kanban board into work: "${title}" (board ${board}, task ${task}).`,
		"Read it with vantuh__kanban__board__read first. Work on it in this session, keep what you learn in its " +
			"description, and move it to `review` when it is finished.",
	].join("\n");
}

type Taken = { session: SessionId };

/** The takes under way, by task: a second press (another tab, another person) joins the first, making no session. */
const underWay = new Map<string, Promise<Taken>>();

/** Takes `task` of `board` into work for the person calling (see the file's head); answers its session. */
export async function takeIntoWork(
	runtime: { readonly value: ServerRuntime },
	store: Reference<typeof KanbanStore>,
	board: BoardId,
	task: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Taken> {
	const principal = ctx.principal;
	if (principal?.kind !== "person")
		throw forbidden("kanban: only a person takes a task into work", { message: messages.message("onlyPeople") });
	const key = `${board}:${task}`;
	const running = underWay.get(key);
	if (running !== undefined) return running;
	const taking = take(runtime, store, board, task, principal, ctx).finally(() => underWay.delete(key));
	underWay.set(key, taking);
	return taking;
}

async function take(
	runtime: { readonly value: ServerRuntime },
	store: Reference<typeof KanbanStore>,
	board: BoardId,
	task: string,
	principal: Extract<PiRoamPrincipal, { kind: "person" }>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Taken> {
	const row = await store.one({ board, task }, ctx);
	if (row === null)
		throw forbidden(`kanban: no task ${task} on this board`, { message: messages.message("notFound") });
	if (row.session !== "") return { session: row.session as SessionId };
	// Where the board lives, as the caller sees it: the session goes there.
	const place = (await ctx.get(ThingPlace, { thing: board })).workspace.value;
	const make = place === "" ? undefined : withTicks(await ctx.get(Workspace, { workspace: place }), "make");
	if (make === undefined)
		throw forbidden(`kanban: no Make where board ${board} lives`, { message: messages.message("cantMakeSession") });
	const { workspace } = await make.makeWorkspace({ kind: SessionWorkspace.name, name: row.title, input: {} }, ctx);
	const session = workspace as unknown as SessionId;
	const author = { kind: "person", person: principal.person, name: principal.name } as const;
	await store.link({ board, task, session }, ctx);
	await runtime.value.host.root(
		async (root) =>
			(await root.get(SessionControl, { session })).send(
				{
					text: firstMessage(board, task, row.title),
					author,
					requestId: `${board}:${task}`,
					whenBusy: "followUp",
				},
				root,
			),
		ctx,
	);
	return { session };
}
