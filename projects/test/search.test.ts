// The project switcher without a page: which project a page is in, the tree, what a query finds and leaves of it, where
// the cursor starts, and what waits where the sidebar doesn't show it.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { KindName, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { waitingElsewhere } from "../row/counts.ts";
import { cursorOf, found, listOf, projectPath, treeOf } from "../switcher/search.ts";

const id = (name: string) => name as WorkspaceId;

/** personal > pi-roam-plugins, trader; work > api, pi-roam-plugins (by its id: fork). */
const PROJECTS = [
	{ row: id("personal"), name: "personal", parent: id("pi") },
	{ row: id("plugins"), name: "pi-roam-plugins", parent: id("personal") },
	{ row: id("trader"), name: "Personal Trader", parent: id("personal") },
	{ row: id("work"), name: "work", parent: id("pi") },
	{ row: id("api"), name: "api", parent: id("work") },
	{ row: id("fork"), name: "pi-roam-plugins", parent: id("work") },
];

it("takes the nearest project above what the page shows that the person is in", () => {
	const row = (workspace: string, kind: KindName, present = true) => ({ workspace, kind, present });
	const pi = row("pi", "pi.things.pi" as KindName);
	const session = row("session", SessionWorkspace.name);
	const ids = (path: Parameters<typeof projectPath<typeof pi>>[0]) =>
		projectPath(path)?.map(({ workspace }) => workspace);
	const [personal, plugins] = [row("personal", Project.name), row("plugins", Project.name)];
	assert.deepEqual(ids([pi, personal, plugins, session]), ["pi", "personal", "plugins"]);
	assert.deepEqual(ids([pi, personal, session]), ["pi", "personal"]);
	assert.deepEqual(ids([pi, personal, row("plugins", Project.name, false), session]), ["pi", "personal"]);
	assert.equal(ids([pi, session]), undefined);
	assert.equal(ids([]), undefined);
});

/** With work > OPD > opd-hub, as deep as the owner's. */
const DEEP = [
	...PROJECTS,
	{ row: id("opd"), name: "OPD", parent: id("work") },
	{ row: id("hub"), name: "opd-hub", parent: id("opd") },
];

const visit = (at: number) => ({ at, session: null, seen: 0 });

it("lists the project visited last first, the others as they come, each with those it lies in", () => {
	const visits = { api: visit(1), plugins: visit(2), gone: visit(3) };
	assert.deepEqual(
		listOf(DEEP, visits).map(({ workspace, path }) => [workspace, path]),
		[
			["plugins", "personal"],
			["api", "work"],
			["personal", undefined],
			["trader", "personal"],
			["work", undefined],
			["fork", "work"],
			["opd", "work"],
			["hub", "work / OPD"],
		],
	);
});

it("draws each project below the one it lies in, a level's in their order", () => {
	const tree = (query = "", projects = DEEP) =>
		treeOf(projects, query).map(
			({ workspace, depth, quiet }) => `${"-".repeat(depth)}${workspace}${quiet ? "?" : ""}`,
		);
	assert.deepEqual(tree(), ["personal", "-plugins", "-trader", "work", "-api", "-fork", "-opd", "--hub"]);
	// Whose own project the reader isn't in stands at the top.
	assert.deepEqual(tree("", DEEP.slice(4)), ["api", "fork", "opd", "-hub"]);
	assert.deepEqual(tree("", []), []);
	// What is found below those it lies in; what a project found by its name holds; the rest is gone.
	assert.deepEqual(tree("hub"), ["work?", "-opd?", "--hub"]);
	assert.deepEqual(tree("opd"), ["work?", "-opd", "--hub"]);
	assert.deepEqual(tree("work"), ["work", "-api", "-fork", "-opd", "--hub"]);
	assert.deepEqual(tree("roam"), ["personal?", "-plugins", "work?", "-fork"]);
	assert.deepEqual(tree("zzz"), []);
});

it("starts the cursor on the project before, with a query on the best match", () => {
	const visits = { personal: visit(1), api: visit(3), hub: visit(4), gone: visit(5) };
	const start = (current: string, query = "") => cursorOf(DEEP, visits, current, query);
	assert.equal(start("hub"), "api");
	assert.equal(start("api"), "hub");
	assert.equal(start("all"), "hub");
	// Of what was never visited none was before.
	assert.equal(cursorOf(DEEP, { hub: visit(4) }, "hub", ""), undefined);
	assert.equal(start("hub", "opd"), "opd");
	assert.equal(start("api", "hub"), "hub");
	assert.equal(start("api", "roam"), "plugins");
	assert.equal(cursorOf(DEEP, { fork: visit(1) }, "api", "roam"), "fork");
	assert.equal(start("api", "zzz"), undefined);
});

it("finds by the name first, then by the names of those it lies in", () => {
	const search = (query: string) => found(listOf(PROJECTS, {}), query).map(({ workspace }) => workspace);
	assert.deepEqual(search("PERSONAL"), ["personal", "trader", "plugins"]);
	assert.deepEqual(search("work"), ["work", "api", "fork"]);
	assert.deepEqual(search("work plug"), ["fork"]);
	assert.deepEqual(search("roam"), ["plugins", "fork"]);
	assert.deepEqual(
		found(listOf(DEEP, {}), "work opd").map(({ workspace }) => workspace),
		["opd", "hub"],
	);
	assert.deepEqual(search("zzz"), []);
	assert.equal(search("  ").length, PROJECTS.length);
});

it("counts the questions of the projects outside the one shown, however deep it is", () => {
	const counts = new Map(
		Object.entries({ personal: 3, plugins: 2, work: 4, api: 4, pi: 9 }).map(([project, waiting]) => [
			id(project),
			{ working: 0, failed: 0, unread: 0, waiting },
		]),
	);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("plugins")), 5);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("personal")), 4);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("trader")), 7);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("pi")), 0);
});
