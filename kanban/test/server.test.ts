// The board kind's server side: its tasks listed, added, moved, described with a version check, edited, removed;
// their attachments; who gets what.

import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	type KindServer,
	kindServer,
	owner,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { BoardKind, PIECE_BYTES_MAX } from "../contract.ts";
import { messages } from "../messages.ts";
import { kanbanPlugin } from "../plugin.ts";
import kanbanServer from "../server.ts";
import { applyEdits } from "../store.ts";
import { attachFile, bytesOf } from "../transfer.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

// A whole server, as attachments are files in its data directory.
let t: TestServer;
let me: Awaited<ReturnType<typeof owner>>;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT] }, context);
	me = await owner(t, context);
});
afterEach(() => t.close(context));

type Held = Reference<typeof BoardKind.contract>;

/** Runs `fn` as the owner on a new board. */
async function onBoard(fn: (ref: Held, ctx: Ctx<PiRoamPrincipal>, board: string) => Promise<void>): Promise<void> {
	const { pi, board } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: me.person } as const;
		const made = await makeThing(things, BoardKind, { workspace: pi, name: "Board", input: {}, by }, ctx);
		return { pi, board: made.thing };
	}, context);
	const held = async (ctx: Ctx<PiRoamPrincipal>) =>
		fn(await ctx.get(BoardKind.contract, { workspace: pi, thing: board }), ctx, board);
	await t.host.root(held, context, { principal: me });
}

describe("a board", () => {
	it("adds, moves, describes and removes tasks, oldest first", async () => {
		await onBoard(async (ref, ctx) => {
			const { task: first } = await ref.add!({ title: "Fix login" }, ctx);
			const { task: second } = await ref.add!({ title: "Ship it", column: "review", description: "notes" }, ctx);
			const listed = await until(ref.tasks!, (list) => list.rows.length === 2, within("two tasks", ctx));
			assert.deepEqual(
				listed.rows.map(({ task, title, column }) => [task, title, column]),
				[
					[first, "Fix login", "todo"],
					[second, "Ship it", "review"],
				],
			);

			await ref.update!({ task: first, column: "doing", title: "Fix the login" }, ctx);
			await ref.update!({ task: first, column: "doing" }, ctx);
			assert.deepEqual(await ref.describe!({ task: first, markdown: "500 on submit", version: 0 }, ctx), {
				version: 1,
			});
			assert.deepEqual(await ref.edit!({ task: first, edits: [{ old: "500", new: "A 500" }] }, ctx), { version: 2 });
			const moved = await until(
				ref.tasks!,
				(list) => list.rows[0]?.version === 2,
				within("the first task described", ctx),
			);
			assert.deepEqual(
				[moved.rows[0]!.title, moved.rows[0]!.column, moved.rows[0]!.description],
				["Fix the login", "doing", "A 500 on submit"],
			);

			await assert.rejects(ref.describe!({ task: first, markdown: "stale", version: 1 }, ctx), {
				message: /version 2, not 1/,
				details: { message: messages.message("changedMeanwhile"), now: 2 },
			});
			const title = "Repair login";
			await assert.rejects(ref.update!({ task: first, title, was: "Fix login" }, ctx), {
				message: /"Fix the login" by now/,
				details: { message: messages.message("titleChanged", "Fix the login"), now: "Fix the login" },
			});
			await ref.update!({ task: first, title, was: "Fix the login" }, ctx);
			await ref.update!({ task: first, title, was: "Fix the login" }, ctx);

			await ref.remove!({ task: second }, ctx);
			await until(ref.tasks!, (list) => list.rows.length === 1, within("one task left", ctx));
		});
	});
});

describe("attachments", () => {
	it("keeps a file's own copy, sent and read in pieces, until it or its task goes", async () => {
		await onBoard(async (ref, ctx, id) => {
			const onDisk = () => readdir(join(t.dataDir, "vantuh.kanban", "attachments", id));
			const { task } = await ref.add!({ title: "Fix login" }, ctx);
			const content = Array.from({ length: PIECE_BYTES_MAX / 4 }, (_, at) => `${at},`).join("");
			const file = new File([content], "журнал входу.txt", { type: "text/plain" });
			const board = { attach: ref.attach!, append: ref.append!, detach: ref.detach!, piece: ref.piece! };
			await attachFile(board, task, file, ctx);
			const listed = await until(
				ref.attachments!,
				(list) => list.rows[0]?.received === file.size,
				within("the file whole", ctx),
			);
			const [kept] = listed.rows;
			assert.ok(kept !== undefined && file.size > PIECE_BYTES_MAX, "more than one piece");
			assert.deepEqual([kept.task, kept.name, kept.type, kept.size], [task, file.name, "text/plain", file.size]);
			assert.equal(new TextDecoder().decode(await bytesOf(board, kept, ctx)), content);

			const { attachment } = kept;
			assert.deepEqual(await onDisk(), [attachment], "a file named by its id, never by the person's name of it");
			const more = { attachment, offset: file.size, bytes: new Uint8Array(1) };
			await assert.rejects(ref.append!(more, ctx), /1 bytes at/, "never past its size");
			await assert.rejects(ref.append!({ ...more, offset: 0 }, ctx), /1 bytes at 0/, "nor over what arrived");
			const outside = { attachment: `./${attachment}`, offset: 0 };
			await assert.rejects(ref.piece!(outside, ctx), /no attachment/, "a path is no attachment");

			await attachFile(board, task, new File([], "empty.txt"), ctx);
			const two = await until(ref.attachments!, (list) => list.rows.length === 2, within("two files", ctx));
			await ref.detach!({ attachment: two.rows[1]!.attachment }, ctx);
			await until(ref.attachments!, (list) => list.rows.length === 1, within("one file left", ctx));
			assert.deepEqual(await onDisk(), [attachment], "the other's file stays");

			await ref.remove!({ task }, ctx);
			await until(ref.attachments!, (list) => list.rows.length === 0, within("none left", ctx));
			assert.deepEqual(await onDisk(), [], "no file outlives its task");
			await assert.rejects(ref.piece!({ attachment, offset: 0 }, ctx), /no attachment/);
			await assert.rejects(attachFile(board, task, file, ctx), /no task/);
		});
	});

	it("clears an upload its page left unfinished a day ago at the next one", async (test) => {
		await onBoard(async (ref, ctx) => {
			const { task } = await ref.add!({ title: "Fix login" }, ctx);
			const file = { task, name: "a.txt", type: "", size: 2 };
			const { attachment: left } = await ref.attach!(file, ctx);
			await ref.append!({ attachment: left, offset: 0, bytes: new Uint8Array(1) }, ctx);
			const now = Date.now();
			test.mock.method(Date, "now", () => now + 25 * 60 * 60 * 1000);
			const { attachment: fresh } = await ref.attach!(file, ctx);
			await ref.attach!(file, ctx);
			const listed = await until(ref.attachments!, (list) => list.rows.length === 2, within("two left", ctx));
			assert.equal(listed.rows[0]!.attachment, fresh, "one under way stays");
			await assert.rejects(ref.piece!({ attachment: left, offset: 0 }, ctx), /no attachment/);
		});
	});

	it("takes an upload cut short off again", async () => {
		const taken: string[] = [];
		const board = {
			attach: async () => ({ attachment: "a" }),
			append: async () => {
				throw new Error("the link went");
			},
			detach: async ({ attachment }: { attachment: string }) => taken.push(attachment),
		};
		await assert.rejects(attachFile(board, "t", new File(["x"], "x.txt"), context), /the link went/);
		assert.deepEqual(taken, ["a"]);
	});
});

describe("who gets what", () => {
	let k: KindServer<typeof BoardKind>;
	beforeEach(async () => {
		k = await kindServer({ name: kanbanPlugin.name, root: ROOT, server: kanbanServer }, BoardKind, context);
	});
	afterEach(() => k.close());

	it("gives a Viewer the tasks only", async () => {
		const vic = await k.person("Vic");
		const board = await k.thingIn(k.pi, "Board", {});
		await k.role(k.pi, board, { kind: "person", person: vic.person }, "viewer");
		await k.holding(vic, k.pi, board, async (ref) => {
			assert.ok(ref.tasks !== undefined);
			assert.equal(ref.add, undefined);
			assert.ok(ref.piece !== undefined);
			assert.equal(ref.attach, undefined);
		});
	});
});

describe("an edit", () => {
	it("replaces each `old` found exactly once, in order", () => {
		assert.equal(
			applyEdits("a b c", [
				{ old: "b", new: "B" },
				{ old: "c", new: "C" },
			]),
			"a B C",
		);
		assert.throws(() => applyEdits("a a", [{ old: "a", new: "b" }]), /more than once/);
		assert.throws(() => applyEdits("a", [{ old: "x", new: "y" }]), /not in the description/);
	});
});
