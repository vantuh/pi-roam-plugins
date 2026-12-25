// "Take into work" on a real server with a faux model: a session made where the board lives, the task linked to it and
// in progress, its first message placed and answered; one session however often it is pressed; people only.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type BoardId, BoardKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let me: Awaited<ReturnType<typeof owner>>;
let project: WorkspaceId;
let board: BoardId;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	me = await owner(t, context);
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(t, { workspace: pi, by: me, script: ["On it."] }, context);
	await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: me.person } as const;
		// Its sessions start in its folder, on the faux model.
		const input = {
			folder: t.home as FolderPath,
			model: { provider, model: "faux-1" as ModelId, thinking: "off" },
		} as const;
		project = (await makeWorkspace(things, Project, { workspace: pi, name: "Site", input, by }, ctx)).workspace;
		board = (await makeThing(things, BoardKind, { workspace: project, name: "Board", input: {}, by }, ctx)).thing;
	}, context);
});
afterEach(() => t?.close(context));

type Held = Reference<typeof BoardKind.contract>;

const asMe = <T>(fn: (ref: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => {
	const held = async (ctx: Ctx<PiRoamPrincipal>) =>
		fn(await ctx.get(BoardKind.contract, { workspace: project, thing: board }), ctx);
	return t.host.root(held, context, { principal: me });
};

/** The session's first final answer, once its agent gave one, and who its message was from. */
async function firstAnswer(session: SessionId) {
	return t.host.root(async (ctx) => {
		const control = await ctx.get(SessionControl, { session });
		for (let tries = 0; tries < 100; tries++) {
			const { answers } = await control.answer({ entries: 10 }, ctx);
			if (answers[0] !== undefined) return answers[0];
			await sleep(100);
		}
		throw new Error("the session's agent never answered");
	}, context);
}

it("starts a session on the task, once, and its agent answers the person's message", async () => {
	const session = await asMe(async (ref, ctx) => {
		const { task } = await ref.add!({ title: "Fix login" }, ctx);
		const [first, second] = await Promise.all([ref.takeIntoWork!({ task }, ctx), ref.takeIntoWork!({ task }, ctx)]);
		assert.equal(first.session, second.session, "pressed twice at once: one session");
		assert.deepEqual(await ref.takeIntoWork!({ task }, ctx), first, "pressed again later: the same one");

		const listed = await until(
			ref.tasks!,
			(list) => list.rows[0]?.session === first.session,
			within("the task linked", ctx),
		);
		assert.equal(listed.rows[0]!.column, "doing");

		const made = await ctx.get(Workspace, { workspace: first.session as unknown as WorkspaceId });
		const info = await until(made.info, (value) => value.present, within("the session", ctx));
		assert.ok(info.present);
		assert.deepEqual([info.kind, info.name, info.parent], [SessionWorkspace.name, "Fix login", project]);
		return first.session;
	});

	const answer = await firstAnswer(session);
	assert.equal(answer.text, "On it.");
	assert.deepEqual(answer.author, { kind: "person", person: me.person, name: me.name });
});

it("refuses a task that is not on the board, making no session", async () => {
	await asMe(async (ref, ctx) => {
		await assert.rejects(ref.takeIntoWork!({ task: "0190a0a0-0000-7000-8000-000000000000" }, ctx), /no task/);
	});
});
