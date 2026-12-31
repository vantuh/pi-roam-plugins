// Who reads and who writes a project's memory, where no other plugin says that one session keeps it.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { person, TEST_MODEL_PROVIDER, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import type { MemoryId, Note, NoteOp } from "../contract.ts";
import { GivenMemory } from "../keepers.ts";
import { add, Places } from "./world.ts";

const repository = await repositoryOf(["memory"]);
after(() => repository.remove());

let server: TestServer;
let w: Places;
let project: WorkspaceId;
let memory: MemoryId;
beforeEach(async () => {
	server = await testServer({ plugins: [repository.root, TEST_MODEL_PROVIDER] }, context);
	w = await Places.on(server);
	project = await w.project("Site");
	memory = await w.memory(project);
});
afterEach(() => server?.close(context));

const given = (line: string, updated: number, slug = "tabs"): Note =>
	({ slug, kind: "decision", line, body: `${line}.`, updated }) as Note;

const slugs = async () =>
	w.as(w.me, project, memory, async (ref) => ref.notes!.value?.map(({ slug, line }) => `${slug}: ${line}`));

it("is written and read by the agent of every session of the project", async () => {
	const [one, two] = [await w.session(project, "One"), await w.session(project, "Two")];
	const { said } = await w.remember(one, memory, add("tabs"), add("phone"));
	assert.equal(said, "Memory: added tabs, added phone.");
	await w.remember(two, memory, { op: "update", slug: "tabs", line: "Tabs it is" });
	assert.deepEqual(await slugs(), ["phone: Note phone", "tabs: Tabs it is"]);
	const [note] = await w.asAgent(two, memory, (ref, ctx) => ref.readNotes!({ slugs: ["phone"] }, ctx));
	assert.equal(note?.body, "All of phone.");
});

it("makes a batch whole or not at all, and refuses what breaks the rules", async () => {
	const one = await w.session(project, "One");
	await w.remember(one, memory, add("tabs"));
	const refused = async (why: RegExp, ...ops: NoteOp[]) => {
		await assert.rejects(w.remember(one, memory, ...ops), why);
		assert.deepEqual(await slugs(), ["tabs: Note tabs"]);
	};
	await refused(/op 2: tabs exists/, add("new"), add("tabs"));
	await refused(/op 2: no memory gone/, { op: "delete", slug: "tabs" }, { op: "delete", slug: "gone" });
	await refused(/kebab-case/, add("Not So"));
	await refused(/one line/, add("two", "one\ntwo"));
	await refused(/add needs kind/, { op: "add", slug: "bare" });
	await refused(/line/, add("long", "x".repeat(161)));
	for (let round = 0; round < 2; round++)
		await w.remember(one, memory, ...Array.from({ length: 50 }, (_, at) => add(`n-${round}-${at}`)));
	const last = Array.from({ length: 50 }, (_, at) => add(`last-${at}`));
	await assert.rejects(w.remember(one, memory, ...last), /151 memories are more than 150/);
});

it("can be made smaller, but not larger, where notes from elsewhere brought it over the limit", async () => {
	const many = (from: string) =>
		Array.from({ length: 105 }, (_, at) => ({
			...given(`${from}-${100 + at}`, at + 1),
			slug: `${from}-${100 + at}`,
		}));
	const give = (notes: Note[]) =>
		w.root(async (ctx) => (await ctx.get(GivenMemory, {})).give({ project, notes }, ctx));
	await give(many("a"));
	await give(many("b"));
	assert.equal((await slugs())?.length, 210, "none is hidden");
	const one = await w.session(project, "One");
	await assert.rejects(w.remember(one, memory, add("more")), /more than 150/);
	await w.remember(one, memory, { op: "delete", slug: "b-204" }, { op: "update", slug: "b-203", line: "Changed" });
	assert.equal((await slugs())?.length, 209);
});

it("belongs to its project alone: a session of a project below neither reads nor writes it", async () => {
	const own = await w.session(project, "Own");
	await w.remember(own, memory, add("secret-plan"));
	const below = await w.project("Docs", project);
	const session = await w.session(below, "Below");
	await w.asAgent(session, memory, async (ref, ctx) => {
		assert.equal(ref.notes!.value, null);
		await assert.rejects(ref.readNotes!({ slugs: ["secret-plan"] }, ctx), /sessions of the project it stands in/);
		await assert.rejects(ref.remember!({ ops: [add("mine")] }, ctx), /sessions of the project it stands in/);
	});
	// It has one of its own, and that is no business of the project above.
	const ownBelow = await w.memory(below);
	await w.remember(session, ownBelow, add("mine"));
	assert.deepEqual(await slugs(), ["secret-plan: Note secret-plan"]);
	await assert.rejects(w.remember(own, ownBelow, add("not-mine")));
});

it("lets people read by their role, and forget as an editor, but not write", async () => {
	const session = await w.session(project, "One");
	await w.remember(session, memory, add("tabs"));
	const viewer = await person(server, { name: "Guest", in: [project], role: "viewer" }, context);
	await w.as(viewer, project, memory, async (ref, ctx) => {
		assert.equal((await ref.readNotes!({ slugs: ["tabs"] }, ctx))[0]?.body, "All of tabs.");
		assert.equal(ref.forget, undefined);
		assert.equal(ref.remember, undefined);
	});
	const editor = await person(server, { name: "Editor", in: [project], role: "editor" }, context);
	await w.as(editor, project, memory, async (ref, ctx) => {
		assert.equal(ref.remember, undefined);
		await ref.forget!({ slug: "tabs" }, ctx);
	});
	assert.deepEqual(await slugs(), []);
	await w.asAgent(session, memory, async (ref) => assert.equal(ref.forget, undefined));
});

it("stands once in a project and nowhere else, and its notes go with it", async () => {
	await assert.rejects(w.memory(project), /already/);
	const session = await w.session(project, "One");
	await assert.rejects(w.memory(session), /belongs to a project/);
	await w.remember(session, memory, add("tabs"));
	await w.root(async (ctx) => {
		const place = withTicks(await ctx.get(Workspace, { workspace: project }), "move")!;
		await place.removeThing({ thing: memory }, ctx);
	});
	memory = await w.memory(project);
	assert.deepEqual(await slugs(), []);
});

it("takes notes from another plugin once, with their dates, and never over a newer one", async () => {
	const give = (at: WorkspaceId, ...notes: Note[]) =>
		w.root(async (ctx) => (await ctx.get(GivenMemory, {})).give({ project: at, notes }, ctx));
	const dated = (at: WorkspaceId, thing: MemoryId) =>
		w.as(w.me, at, thing, async (ref) => ref.notes!.value?.map(({ line, updated }) => [line, updated]));
	// Where there is one, and again as after a crash.
	for (let round = 0; round < 2; round++) await give(project, given("Tabs", 5), given("Phone", 6, "phone"));
	assert.deepEqual(await dated(project, memory), [
		["Phone", 6],
		["Tabs", 5],
	]);
	await give(project, given("Older", 4), given("Newer", 7, "phone"));
	assert.deepEqual(await dated(project, memory), [
		["Newer", 7],
		["Tabs", 5],
	]);
});
