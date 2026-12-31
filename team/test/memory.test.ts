// The team beside the plugin that keeps a project's memory: who writes, the notes from before that was a plugin of its own,
// and each of the two without the other.

import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	arr,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	method,
	nul,
	obj,
	type SessionId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callAnswer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type MemoryId, Note } from "../../memory/contract.ts";
import { add, Places } from "../../memory/test/world.ts";
import { READ_TOOL, REMEMBER_TOOL } from "../../memory/tools.ts";
import { onStore } from "../../projects/test/store.ts";
import type { TeamId } from "../contract.ts";
import { teamPlugin } from "../plugin.ts";
import { OldNotes } from "../store/tables.ts";
import { PLUGINS, WITH_MEMORY, World } from "./world.ts";

let w: World;
afterEach(() => w?.close());

/** The memory of the team's project, as soon as there is one. */
async function memory(): Promise<MemoryId> {
	for (let tries = 0; tries < 100; tries++) {
		const [thing] = await places().memories(w.project);
		if (thing !== undefined) return thing;
		await sleep(100);
	}
	throw new Error("the project got no memory");
}

const places = () => new Places(w.server, w.me);
const notes = async (thing: MemoryId) =>
	places().as(w.me, w.project, thing, async (ref, ctx) => ref.readNotes!({ slugs: ["a", "b", "c", "d"] }, ctx));

/** The team's own store as it was while Main's notes were in it: how they were written there. */
const OldStore = teamPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({ notes: arr(Note) }), nul()) },
});

/** Pi Roam's own store, while the server is stopped. */
const storeOf = (dataDir: string) => join(dataDir, "server", "store.sqlite");

/**
 * Starts Pi anew; `before` first writes notes as the version before did, whose Pi it was until then. `lost`: a table whose
 * rows a crash kept from being written.
 */
async function again(plugins: string[], before: readonly Note[] = [], lost = ""): Promise<void> {
	const { dataDir } = w.server;
	await w.server.stop(context);
	if (lost !== "") {
		const db = new DatabaseSync(storeOf(dataDir));
		assert.equal(db.prepare(`DELETE FROM "${lost}"`).run().changes, 1);
		db.close();
	}
	const old = defineFacet((host) => {
		host.serve(OldStore, (_params, self) => {
			const rows = self.table(OldNotes);
			return {
				put: ({ notes }, ctx) =>
					self.tx(async (tx) => {
						for (const note of notes) tx.put(rows, { team: w.team as TeamId, ...note });
						return null;
					}, ctx),
			};
		});
	});
	if (before.length > 0)
		await onStore(storeOf(dataDir), old, async (host) =>
			(await host.get(OldStore, {}, context)).put({ notes: [...before] }, context),
		);
	w.server = await testServer({ plugins, dataDir }, context);
}

const note = (slug: string, updated: number, line = `Note ${slug}`): Note =>
	({ slug, kind: "lesson", line, body: `All of ${slug}, ${updated}.`, updated }) as Note;

it("takes over the notes from before, once, each as it was", async () => {
	w = await new World().open({}, {}, undefined, PLUGINS);
	const [a, b, c] = [note("a", 1_000), note("b", 2_000), note("c", 3_000)];
	await again(WITH_MEMORY, [a, b, c]);
	const thing = await memory();
	assert.deepEqual(await notes(thing), [a, b, c]);
	// Whoever still runs the version before sees them there, and writes nowhere.
	await w.as(w.main, async (ref, ctx) => {
		assert.deepEqual(
			ref.memory!.value.map(({ slug }) => slug),
			["a", "b", "c"],
		);
		await assert.rejects(ref.remember!({ ops: [add("lost")] }, ctx), /plugin of its own now/);
	});

	// Cut off right after the memory was made, before that was written down: nothing twice, nothing lost.
	await again(WITH_MEMORY, [], "vantuh.team.store:vantuh.team.moved-notes");
	await sleep(1_500);
	assert.deepEqual(await places().memories(w.project), [thing]);
	assert.deepEqual(await notes(thing), [a, b, c]);

	// What was forgotten since doesn't come back.
	await places().as(w.me, w.project, thing, (ref, ctx) => ref.forget!({ slug: "b" }, ctx));
	await again(WITH_MEMORY);
	await sleep(1_500);
	assert.deepEqual(await notes(await memory()), [a, c]);

	// The version before ran once more, and Main wrote there: only that is new here.
	const [newer, d] = [note("a", 4_000, "Another a"), note("d", 5_000)];
	await again(PLUGINS, [newer, d]);
	await sleep(1_500);
	await again(WITH_MEMORY);
	for (let tries = 0; (await notes(thing)).length < 3 && tries < 50; tries++) await sleep(100);
	assert.deepEqual(await notes(thing), [newer, c, d]);
	assert.deepEqual(await places().memories(w.project), [thing]);

	// A memory that somebody deletes stays deleted.
	await w.root(async (ctx) => {
		const place = withTicks(await ctx.get(Workspace, { workspace: w.project }), "move")!;
		await place.removeThing({ thing }, ctx);
	});
	await again(WITH_MEMORY);
	await sleep(1_500);
	assert.deepEqual(await places().memories(w.project), []);
});

it("lets only Main write, while the project's other sessions read", async () => {
	w = await new World().open({}, {}, undefined, WITH_MEMORY);
	const thing = await memory();
	const { session } = await w.started("One");
	const other = await places().session(w.project, "Other");
	await places().remember(w.main, thing, add("tabs"));
	for (const reader of [session, other]) {
		await assert.rejects(places().remember(reader, thing, add("mine")), /only Main does this/);
		const [read] = await places().asAgent(reader, thing, (ref, ctx) => ref.readNotes!({ slugs: ["tabs"] }, ctx));
		assert.equal(read?.body, "All of tabs.");
	}
});

/** All the models of a session read, and what it answered. */
const readBy = async (session: SessionId) => JSON.stringify(await places().read(session));

/** The messages the model reads in place of the last one with a note before it. A page gets no such edits. */
async function lastWithNotes(session: SessionId): Promise<readonly unknown[]> {
	await w.server.stop(context);
	const store = join(w.server.dataDir, "workers", session, "store.sqlite");
	const db = new DatabaseSync(store, { readOnly: true });
	try {
		const rows = db.prepare('SELECT record FROM "pi.harness.durable:entries"').all() as { record: string }[];
		const edits = rows.map(({ record }) => JSON.parse(record)).filter(({ kind }) => /^vantuh/.test(kind));
		return edits
			.sort((a, b) => a.id - b.id)
			.at(-1)
			.edits[0].messages.map(({ content }: { content: unknown }) => content);
	} finally {
		db.close();
	}
}

it("tells Main how things stand and what is new in its memory, both before the same message", async () => {
	const main = ["First.", callAnswer(REMEMBER_TOOL, { ops: [add("tabs")] }), "Second.", "Third."];
	w = await new World().open({ main }, {}, undefined, WITH_MEMORY);
	await memory();
	await places().say(w.main, "Hello", /First/);
	await places().say(w.main, "Remember the tabs", /Second/);
	const { session } = await w.started("One");
	await places().say(w.main, "And now?", /Third/);
	assert.match(await readBy(w.main), new RegExp(`why something is as it is .{0,4}${READ_TOOL}`));
	// The coordinator starts with the list.
	for (let tries = 0; !(await readBy(session)).includes("project_memory") && tries < 100; tries++) await sleep(100);
	assert.match(await readBy(session), /What this project's Main wrote down.*tabs \[fact\]: Note tabs/);
	const [now, changes, said, ...more] = await lastWithNotes(w.main);
	assert.match(String(now), /^<now>\nCoordinators at work:\n- "One"[\s\S]*<\/now>$/);
	assert.match(
		String(changes),
		/^<project_memory_changes>\n- tabs \[fact\]: Note tabs \(updated .*\)\n<\/project_memory_changes>$/,
	);
	assert.match(JSON.stringify(said), /And now\?/);
	assert.deepEqual(more, []);
});

it("says nothing of a memory while that plugin is off", async () => {
	w = await new World().open({ main: ["First."] }, {}, undefined, PLUGINS);
	await places().say(w.main, "Hello", /First/);
	const read = await readBy(w.main);
	assert.match(read, /You are Main/);
	const [team] = /<team>.*?<\/team>/.exec(read) ?? [];
	assert.doesNotMatch(team!, /the memory|vantuh__memory/);
	assert.doesNotMatch(read, /project_memory|vantuh__memory/);
});
