// "Take into work" on a real server with a faux model: a session made where the board lives, the task linked to it and
// in progress, its first message placed and answered; one session however often it is pressed; people only. Its agent
// reads the task's attachments as files of its machine. Where another plugin has a taker, that one is told once.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type BoardId, BoardKind } from "../contract.ts";
import { takeIntoWork } from "../dispatch.ts";
import { KanbanStore } from "../store.ts";
import type { CardTaker } from "../takers.ts";
import { attachFile } from "../transfer.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** What the agent does first: each attachment of its board's tasks read as a file, what they said kept in `seen.txt`. */
const READ_ATTACHMENTS = callAnswer("codemode", {
	code: `const [{ thing: board }] = await tools.pi__things__workspace__things({ kind: "vantuh__kanban__board" });
		const seen = [];
		for (const { task } of (await tools.vantuh__kanban__board__list({ board })).tasks)
			for (const { attachment } of (await tools.vantuh__kanban__board__read({ board, task })).attachments) {
				const { path } = await tools.vantuh__kanban__board__attachment({ board, attachment });
				seen.push(path, await tools.read({ path }));
			}
		await tools.write({ path: "seen.txt", content: seen.join("\\n") });`,
});

let t: TestServer;
let me: Awaited<ReturnType<typeof owner>>;
let project: WorkspaceId;
let board: BoardId;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	me = await owner(t, context);
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(
		t,
		{ workspace: pi, by: me, script: [READ_ATTACHMENTS, "On it."] },
		context,
	);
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

/** All that `session`'s main conversation holds. */
const saidIn = (session: SessionId) =>
	t.host.root(async (ctx) => {
		const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
		return JSON.stringify((await feed.entries({ limit: 100, order: "ascending" }, ctx)).items);
	}, context);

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

it("gives the task's agent its attachments as files", async () => {
	const session = await asMe(async (ref, ctx) => {
		const { task } = await ref.add!({ title: "Fix login" }, ctx);
		const file = new File(["500 on submit"], "лог входу.txt", { type: "text/plain" });
		await attachFile({ attach: ref.attach!, append: ref.append!, detach: ref.detach! }, task, file, ctx);
		return (await ref.takeIntoWork!({ task }, ctx)).session;
	});
	await firstAnswer(session);
	const [path, ...text] = (await readFile(join(t.home, "seen.txt"), "utf8")).split("\n");
	assert.match(path!, new RegExp(`/${session}/[0-9a-f]{8}-лог входу\\.txt$`));
	assert.match(text.join("\n"), /500 on submit/);
});

it("can be pressed again after a failure halfway: the same session, told once", async () => {
	const { task } = await asMe((ref, ctx) => ref.add!({ title: "Fix login" }, ctx));
	const runtime = await t.host.registry(ServerRuntime, context);
	const { host } = runtime.value;
	/** Presses where the message can't be sent, or the task can't be linked after it. */
	const press = (fails?: "send" | "link") =>
		t.host.root(
			async (ctx) => {
				const store = await ctx.get(KanbanStore, {});
				const link: typeof store.link = async (args, ctx) => {
					if (fails === "link") throw new Error("no link");
					return store.link(args, ctx);
				};
				// The message is what the server sends as itself.
				const root: typeof host.root = async (fn, ctx, options) => {
					if (fails === "send" && options === undefined) throw new Error("no answer");
					return host.root(fn, ctx, options);
				};
				const parts = {
					runtime: { value: { ...runtime.value, host: { ...host, root } } as ServerRuntime },
					takers: { value: [] },
					store: { one: store.one, made: store.made, keep: store.keep, link } as typeof store,
				};
				return takeIntoWork(parts, board, task, ctx);
			},
			context,
			{ principal: me },
		);
	const listed = () =>
		asMe(async (ref, ctx) => (await until(ref.tasks!, () => true, within("the tasks", ctx))).rows[0]!);
	for (const [fails, says] of [
		["send", /no answer/],
		["send", /no answer/],
		["link", /no link/],
	] as const) {
		await assert.rejects(press(fails), says);
		const { column, session } = await listed();
		assert.deepEqual([column, session], ["todo", ""], "to be pressed again");
	}
	const { session } = await press();
	assert.deepEqual([(await listed()).column, (await listed()).session], ["doing", session]);
	const made = await t.host.root(async (ctx) => {
		const children = await (await ctx.get(Workspace, { workspace: project })).children.watch(ctx);
		await children.stop();
		return children.value.rows.filter(({ kind }) => kind === SessionWorkspace.name);
	}, context);
	assert.deepEqual(
		made.map(({ workspace }) => workspace),
		[session],
	);
	await firstAnswer(session);
	assert.equal((await saidIn(session)).split("Take this task").length, 2, "said once");
});

it("goes through when the page that pressed is gone meanwhile", async () => {
	const { task } = await asMe((ref, ctx) => ref.add!({ title: "Fix login" }, ctx));
	const page = new AbortController();
	await asMe(async (ref, ctx) => {
		const pressed = ref.takeIntoWork!({ task }, withAbortSignal(page.signal, ctx));
		setTimeout(() => page.abort(), 30);
		await assert.rejects(pressed);
		const { rows } = await until(ref.tasks!, ({ rows }) => rows[0]!.session !== "", within("the task linked", ctx));
		await firstAnswer(rows[0]!.session as SessionId);
	});
});

it("tells a taker once, whatever fails, and leaves the card where it is until they are told", async () => {
	const { task, session } = await asMe(async (ref, ctx) => {
		const { task: other } = await ref.add!({ title: "Another" }, ctx);
		return { ...(await ref.add!({ title: "Fix login" }, ctx)), ...(await ref.takeIntoWork!({ task: other }, ctx)) };
	});
	await firstAnswer(session);
	const runtime = await t.host.registry(ServerRuntime, context);
	const press = (to: SessionId, linked = true) =>
		t.host.root(
			async (ctx) => {
				const store = await ctx.get(KanbanStore, {});
				const link: typeof store.link = async (args, ctx) => {
					if (!linked) throw new Error("no link");
					return store.link(args, ctx);
				};
				const taker: CardTaker = async ({ title }) => ({ session: to, text: `Take ${title}.` });
				const parts = { runtime, takers: { value: [taker] }, store: { one: store.one, link } as typeof store };
				return takeIntoWork(parts, board, task, ctx);
			},
			context,
			{ principal: me },
		);
	const now = () =>
		t.host.root(async (ctx) => (await (await ctx.get(KanbanStore, {})).one({ board, task }, ctx))!, context);

	await assert.rejects(press("0190a0a0-0000-7000-8000-000000000000" as SessionId));
	assert.equal((await now()).column, "todo");
	await assert.rejects(press(session, false), /no link/);
	assert.equal((await now()).column, "todo");
	assert.deepEqual(await press(session), { session });
	assert.deepEqual([(await now()).column, (await now()).session], ["doing", session]);
	assert.equal((await saidIn(session)).split("Take Fix login.").length, 2, "said once");
});
