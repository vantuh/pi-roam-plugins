// "Take into work": a task handed to a new session where its board lives. The session is made as the person who asked
// (their Make there decides, as + New would), so they are its maker; its first message is theirs, naming the board and
// the task, placed as the server through `SessionControl` (which admits only the server: the plugin took the person
// from their own signed-in call, never from the request). Then the task moves to In progress, linked to the session.
// Where another plugin has somebody who takes the cards (`takers.ts`), no session is made: theirs gets the message and the
// link. It holds many cards at once, and one back in To do can be handed to it again.

import {
	BACKGROUND_CONTEXT,
	type Ctx,
	forbidden,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	ThingPlace,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { BoardId } from "./contract.ts";
import { messages } from "./messages.ts";
import type { KanbanStore } from "./store.ts";
import type { Card, CardTaker } from "./takers.ts";

/** The first message a task's session gets: the board and the task by id, and what to do with them. */
function firstMessage(board: BoardId, task: string, title: string): string {
	return [
		`Take this task from the kanban board into work: "${title}" (board ${board}, task ${task}).`,
		"Read it with vantuh__kanban__board__read first. Work on it in this session, keep what you learn in its " +
			"description, and move it to `review` when it is finished.",
	].join("\n");
}

type Taken = { session: SessionId };

/** What a take works with. */
type Parts = {
	readonly runtime: { readonly value: ServerRuntime };
	readonly takers: { readonly value: readonly CardTaker[] };
	readonly store: Reference<typeof KanbanStore>;
};

/** The takes under way, by task: a second press (another tab, another person) joins the first, making no session. */
const underWay = new Map<string, Promise<Taken>>();

/** Takes `task` of `board` into work for the person calling (see the file's head); answers its session. */
export async function takeIntoWork(
	parts: Parts,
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
	// To its end, also when the page that asked is closed or loaded anew meanwhile.
	const taking = parts.runtime.value.host
		.root((own) => take(parts, board, task, principal, own), BACKGROUND_CONTEXT, { principal })
		.finally(() => underWay.delete(key));
	underWay.set(key, taking);
	return taking;
}

async function take(
	{ runtime, takers, store }: Parts,
	board: BoardId,
	task: string,
	principal: Extract<PiRoamPrincipal, { kind: "person" }>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Taken> {
	const row = await store.one({ board, task }, ctx);
	if (row === null)
		throw forbidden(`kanban: no task ${task} on this board`, { message: messages.message("notFound") });
	const author = { kind: "person", person: principal.person, name: principal.name } as const;
	const send = (session: SessionId, text: string, requestId: string) => {
		const once = () =>
			runtime.value.host.root(
				async (root) =>
					(await root.get(SessionControl, { session })).send(
						{ text, author, requestId, whenBusy: "followUp" },
						root,
					),
				ctx,
			);
		// The worker of a session at rest leaves by itself, and a call that comes in just then is lost with it. The next
		// one starts a new worker, and by its id the message is there only once.
		return once().catch((error) => {
			if (isChordError(error, "unavailable")) return once();
			throw error;
		});
	};
	// Where the board lives, as the caller sees it: the session goes there.
	const place = (await ctx.get(ThingPlace, { thing: board })).workspace.value;
	const taker = place === "" ? undefined : await takerOf(takers.value, { place, board, task, title: row.title }, ctx);
	const handedBack = row.column === "todo" && row.session === taker?.session;
	if (row.session !== "" && !handedBack) return { session: row.session as SessionId };
	if (taker?.text !== undefined) {
		const { session, text } = taker;
		// Sent first, under an id that stays until the card is moved: whatever fails, pressing again sends nothing twice.
		await send(session, text, `${board}:${task}:${row.movedAt}`);
		// It may have moved the card by now.
		await store.link({ board, task, session, movedAt: row.movedAt }, ctx);
		return { session };
	}
	const session = ((await store.made({ board, task }, ctx)) ||
		(await make(place, board, row.title, ctx))) as SessionId;
	// Kept before it is told, linked after: whatever fails, pressing again makes no second one and sends nothing twice.
	await store.keep({ board, task, session }, ctx);
	await send(session, firstMessage(board, task, row.title), `${board}:${task}`);
	await store.link({ board, task, session, movedAt: row.movedAt }, ctx);
	return { session };
}

/** Makes a session where the board lives, as the person calling. */
async function make(place: string, board: BoardId, name: string, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	const here =
		place === "" ? undefined : withTicks(await ctx.get(Workspace, { workspace: place as WorkspaceId }), "make");
	if (here === undefined)
		throw forbidden(`kanban: no Make where board ${board} lives`, { message: messages.message("cantMakeSession") });
	return (await here.makeWorkspace({ kind: SessionWorkspace.name, name, input: {} }, ctx)).workspace;
}

/** The first of `takers` that takes `card` for the person calling. */
async function takerOf(takers: readonly CardTaker[], card: Card, ctx: Ctx<PiRoamPrincipal>) {
	for (const taker of takers) {
		const taken = await taker(card, ctx);
		if (taken !== undefined) return taken;
	}
	return undefined;
}
