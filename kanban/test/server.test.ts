// The board kind's server side: its tasks listed, added, moved, described with a version check, edited, removed; who
// gets what.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../contract.ts";
import { kanbanPlugin } from "../plugin.ts";
import kanbanServer from "../server.ts";
import { applyEdits } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof BoardKind>;
beforeEach(async () => {
	k = await kindServer({ name: kanbanPlugin.name, root: ROOT, server: kanbanServer }, BoardKind, context);
});
afterEach(() => k.close());

describe("a board", () => {
	it("adds, moves, describes and removes tasks, oldest first", async () => {
		const ann = await k.person("Ann");
		const board = await k.thingIn(k.pi, "Board", {});
		await k.holding(ann, k.pi, board, async (ref, ctx) => {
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

			await assert.rejects(ref.describe!({ task: first, markdown: "stale", version: 1 }, ctx), /version 2, not 1/);

			await ref.remove!({ task: second }, ctx);
			await until(ref.tasks!, (list) => list.rows.length === 1, within("one task left", ctx));
		});
	});
});

describe("who gets what", () => {
	it("gives a Viewer the tasks only", async () => {
		const vic = await k.person("Vic");
		const board = await k.thingIn(k.pi, "Board", {});
		await k.role(k.pi, board, { kind: "person", person: vic.person }, "viewer");
		await k.holding(vic, k.pi, board, async (ref) => {
			assert.ok(ref.tasks !== undefined);
			assert.equal(ref.add, undefined);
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
