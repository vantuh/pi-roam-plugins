// The task kind's server side: a make's start, status and priority changes, the description, and who gets what.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { TaskKind } from "../contract.ts";
import { tasksPlugin } from "../plugin.ts";
import tasksServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof TaskKind>;
beforeEach(async () => {
	k = await kindServer({ name: tasksPlugin.name, root: ROOT, server: tasksServer }, TaskKind, context);
});
afterEach(() => k.close());

describe("a task", () => {
	it("starts as todo and medium with an empty description", async () => {
		const ann = await k.person("Ann");
		const task = await k.thingIn(k.pi, "Fix login");
		await k.holding(ann, k.pi, task, async (ref, ctx) => {
			await until(ref.status!, (status) => status === "todo", within("the status", ctx));
			assert.equal(ref.priority!.value, "medium");
			assert.deepEqual(await ref.readText!({}, ctx), { markdown: "" });
		});
	});

	it("starts from the make's input", async () => {
		const ann = await k.person("Ann");
		const task = await k.thingIn(k.pi, "Fix login", {
			status: "research",
			priority: "high",
			description: "Why does it 500?",
		});
		await k.holding(ann, k.pi, task, async (ref, ctx) => {
			await until(ref.status!, (status) => status === "research", within("the status", ctx));
			assert.equal(ref.priority!.value, "high");
			assert.deepEqual(await ref.readText!({}, ctx), { markdown: "Why does it 500?" });
		});
	});

	it("changes status, priority and description for Write", async () => {
		const ann = await k.person("Ann");
		const task = await k.thingIn(k.pi, "Fix login", { description: "one" });
		await k.holding(ann, k.pi, task, async (ref, ctx) => {
			await ref.setStatus!({ status: "doing" }, ctx);
			await ref.setPriority!({ priority: "lowest" }, ctx);
			await until(ref.status!, (status) => status === "doing", within("the status", ctx));
			await until(ref.priority!, (priority) => priority === "lowest", within("the priority", ctx));
			await ref.edit!({ edits: [{ old: "one", new: "two" }] }, ctx);
			assert.deepEqual(await ref.readText!({}, ctx), { markdown: "two" });
		});
	});
});

describe("who gets what", () => {
	it("gives a Viewer Read only", async () => {
		const vic = await k.person("Vic");
		const task = await k.thingIn(k.pi, "Fix login");
		await k.role(k.pi, task, { kind: "person", person: vic.person }, "viewer");
		await k.holding(vic, k.pi, task, async (ref) => {
			assert.ok(ref.status !== undefined);
			assert.equal(ref.setStatus, undefined);
		});
	});
});
