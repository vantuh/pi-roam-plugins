// What stands where on the dashboard, without a page.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { EpochMs, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { keptLayout, type Layout, type Overview, overviewOf, restOf } from "../dashboard/overview.ts";

const id = (name: string) => name as WorkspaceId;
const row = (name: string, parent: string, at: number) => ({
	row: id(name),
	parent: id(parent),
	name,
	touchedAt: at as EpochMs,
	attention: "none" as "none" | "working" | "failed",
	summary: { run: "idle", busy: 0, answeredAt: 9, main: "1" },
	marks: { [ReadAt.name]: 9 },
});
const session = (name: string, parent: string, at: number, state: "rests" | "working" | "failed" | "unread") => ({
	...row(name, parent, at),
	attention: state === "working" || state === "failed" ? state : ("none" as const),
	marks: { [ReadAt.name]: state === "unread" ? 5 : 9 },
});
const asks = (name: string, workspace = name) => ({ workspace: id(workspace), session: id(name) });

const projects = [
	row("work", "pi", 1),
	row("shop", "work", 2),
	row("docs", "shop", 3),
	row("personal", "pi", 4),
	row("roam", "personal", 5),
	row("empty", "pi", 6),
];

/** "place: its sessions" for each card, then the quiet ones in one. */
const shown = ({ cards, quiet }: Layout) => [
	...cards.map(({ place, sessions }) => `${place}: ${sessions.join(" ")}`),
	quiet.join(" "),
];
const signs = ({ places }: Overview, place: string, rows: readonly string[]) =>
	restOf(places.get(id(place))!, rows.map(id));

it("counts each session at its nearest project, and lists no mere container", () => {
	const all = overviewOf(
		id("pi"),
		projects,
		[
			session("cart", "shop", 20, "working"),
			session("pages", "docs", 30, "unread"),
			session("old", "roam", 10, "rests"),
		],
		[],
	);
	assert.deepEqual(shown(all.layout), ["shop: cart", "docs: pages", "roam empty"]);
	assert.equal(all.places.get(id("docs"))!.path, "work / shop");
	assert.equal(all.places.get(id("personal"))!.path, undefined);
	assert.equal(all.places.get(id("roam"))!.at, 10);
	// With a session of its own the container is a project like any other.
	assert.deepEqual(shown(overviewOf(id("pi"), projects, [session("plan", "work", 9, "rests")], []).layout), [
		"work empty roam docs",
	]);
});

it("puts first what needs the person, then the newest, in a card and among them", () => {
	const all = overviewOf(
		id("pi"),
		projects,
		[
			session("unread", "roam", 90, "unread"),
			session("works", "roam", 50, "working"),
			session("works-newer", "roam", 60, "working"),
			session("broke", "roam", 10, "failed"),
			session("asks", "roam", 5, "working"),
			session("rests", "roam", 99, "rests"),
			session("newest", "docs", 100, "working"),
			session("broke-too", "shop", 1, "failed"),
		],
		[asks("asks"), asks("asks")],
	);
	assert.deepEqual(shown(all.layout), [
		"roam: asks broke works-newer works unread",
		"shop: broke-too",
		"docs: newest",
		"empty",
	]);
	assert.equal(all.places.get(id("roam"))!.at, 99);
	assert.equal(all.sessions.get(id("asks"))!.waiting, 2);
	// The session that asks shows the number, not that it works.
	assert.deepEqual(all.counts, { waiting: 2, failed: 2, working: 3, unread: 1 });
});

it("shows a failed session that asks as both", () => {
	const { counts, sessions } = overviewOf(id("pi"), projects, [session("both", "roam", 5, "failed")], [asks("both")]);
	assert.deepEqual(counts, { waiting: 1, failed: 1, working: 0, unread: 0 });
	assert.equal(sessions.get(id("both"))!.status, "failed");
});

it("has a card for Global only while something goes on there", () => {
	const loose = (state: "rests" | "working") =>
		overviewOf(id("pi"), projects, [session("loose", "pi", 9, state)], []).layout;
	assert.deepEqual(shown(loose("working")), ["pi: loose", "empty roam docs"]);
	assert.deepEqual(shown(loose("rests")), ["empty roam docs"]);
	assert.deepEqual(shown(overviewOf(id("pi"), [], [], []).layout), [""]);
	// A project whose own parent the reader isn't in doesn't pass that one off as Global.
	const inside = [row("inner", "hidden", 1), ...projects];
	const { places } = overviewOf(id("pi"), inside, [session("loose", "pi", 9, "working")], []);
	assert.equal(places.get(id("pi"))!.busy.length, 1);
	assert.equal(places.has(id("hidden")), false);
});

it("counts a question that no listed session asks at its project, else at Global", () => {
	const all = overviewOf(id("pi"), projects, [], [{ workspace: id("roam"), session: undefined }, asks("gone")]);
	assert.deepEqual(shown(all.layout), ["roam: ", "pi: ", "empty docs"]);
	assert.deepEqual(signs(all, "roam", []), { waiting: 1, status: "idle" });
	assert.equal(all.counts.waiting, 2);
});

it("keeps everything in its place, with what is new at the end and a sign for what has no row", () => {
	const before = overviewOf(
		id("pi"),
		projects,
		[session("a", "roam", 9, "working"), session("b", "roam", 8, "working"), session("c", "shop", 7, "working")],
		[],
	);
	const now = overviewOf(
		id("pi"),
		[...projects.filter((project) => project.row !== "empty"), row("fresh", "pi", 50)],
		[
			session("a", "roam", 9, "rests"),
			session("new", "roam", 30, "unread"),
			session("c", "shop", 7, "failed"),
			session("pages", "docs", 40, "working"),
			session("loose", "pi", 41, "working"),
		],
		[asks("pages")],
	);
	const kept = keptLayout(before.layout, now);
	assert.deepEqual(shown(before.layout), ["roam: a b", "shop: c", "empty docs"]);
	assert.deepEqual(shown(kept), ["roam: a", "shop: c", "docs pi fresh"]);
	assert.deepEqual(signs(now, "roam", ["a"]), { waiting: 0, status: "unread" });
	assert.deepEqual(signs(now, "shop", ["c"]), { waiting: 0, status: "idle" });
	assert.deepEqual(signs(now, "docs", []), { waiting: 1, status: "working" });
});
