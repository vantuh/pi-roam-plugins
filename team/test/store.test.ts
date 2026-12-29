// The team's tasks from before one could be for a card, opened by today's code.

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, method, nul, obj } from "@earendil-works/pi-roam/v1";
import { onStore } from "../../projects/test/store.ts";
import { teamPlugin } from "../plugin.ts";
import { serveStore, TeamStore } from "../store/store.ts";
import { type TaskRow, TasksV1 } from "../store/tables.ts";

const OldStore = teamPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({}), nul()) },
});

it("keeps tasks from before they could be for a card, as for none", async (test) => {
	const folder = await mkdtemp(join(tmpdir(), "team-store-"));
	test.after(() => rm(folder, { recursive: true, force: true }));
	const path = join(folder, "store.db");
	const old = {
		...{ task: "t", team: "team", project: "p", title: "Old", prompt: "Do", call: "c", state: "working" },
		...{ session: "s", folder: "/r", target: "main", base: "", gitBranch: "team/old", worktree: "/w", prepared: 1 },
		...{ detail: "", stopped: "", commit: "", message: "", summary: "", note: "", merged: "", mergedOn: "" },
		...{ request: "", asked: 0, landed: "", waitsFor: "", cleaned: 0, archived: 0, startedAt: 1, changedAt: 2 },
	} as Omit<TaskRow, "board" | "card" | "followed">;
	const before = defineFacet((host) => {
		host.serve(OldStore, (_params, self) => {
			const tasks = self.table(TasksV1);
			return {
				put: (_args, ctx) =>
					self.tx(async (tx) => {
						tx.put(tasks, old);
						return null;
					}, ctx),
			};
		});
	});
	await onStore(path, before, async (host) => (await host.get(OldStore, {}, context)).put({}, context));
	await onStore(path, defineFacet(serveStore), async (host) => {
		const store = await host.get(TeamStore, {}, context);
		const { items } = await store.tasks.one.page({ task: old.task }, 1, context);
		assert.deepEqual(items, [{ ...old, board: "", card: "", followed: 0 }]);
	});
});
