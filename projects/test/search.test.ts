// The project switcher without a page: which project a page is in, the list's order, what a query finds, and what waits
// where the sidebar doesn't show it.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { KindName, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { found, listOf, projectPath, waitingElsewhere } from "../search.ts";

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

it("lists the project visited last first, the others as they come, each with the one it is in", () => {
	const visit = (at: number) => ({ at, session: null, seen: 0 });
	const visits = { api: visit(1), plugins: visit(2), gone: visit(3) };
	assert.deepEqual(
		listOf(PROJECTS, visits).map(({ workspace, parent }) => [workspace, parent]),
		[
			["plugins", "personal"],
			["api", "work"],
			["personal", undefined],
			["trader", "personal"],
			["work", undefined],
			["fork", "work"],
		],
	);
});

it("finds by the name first, then by the name of the project it is in", () => {
	const search = (query: string) => found(listOf(PROJECTS, {}), query).map(({ workspace }) => workspace);
	assert.deepEqual(search("PERSONAL"), ["personal", "trader", "plugins"]);
	assert.deepEqual(search("work"), ["work", "api", "fork"]);
	assert.deepEqual(search("work plug"), ["fork"]);
	assert.deepEqual(search("roam"), ["plugins", "fork"]);
	assert.deepEqual(search("zzz"), []);
	assert.equal(search("  ").length, PROJECTS.length);
});

it("counts the questions of the projects outside the one shown, however deep it is", () => {
	const counts = new Map(
		Object.entries({ personal: 3, plugins: 2, work: 4, api: 4, pi: 9 }).map(([project, waiting]) => [
			id(project),
			{ working: 0, unread: 0, waiting },
		]),
	);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("plugins")), 5);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("personal")), 4);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("trader")), 7);
	assert.equal(waitingElsewhere(PROJECTS, counts, id("pi")), 0);
});
