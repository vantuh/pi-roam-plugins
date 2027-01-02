// The rail's project rows without a page: their letters, their colours, and what is counted below which
// project.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { colorsOf } from "../row/colors.ts";
import { countsOf } from "../row/counts.ts";
import { lettersOf } from "../row/letters.ts";
import { withoutStatus } from "../silent.ts";

const id = (name: string) => name as WorkspaceId;

it("takes the letters of the first two words, else a word's first two", () => {
	const names = ["pi-roam-plugins", "glabscope", "Personal Trader 2", "Нотатки", "3d_print", "x", ""];
	assert.deepEqual(names.map(lettersOf), ["PR", "GL", "PT", "НО", "3P", "X", ""]);
});

it("counts agents, requests, failures and unread answers for every project above a session", () => {
	const projects = [
		{ row: id("area"), parent: id("pi") },
		{ row: id("plugins"), parent: id("area") },
		{ row: id("quiet"), parent: id("area") },
	];
	const session = (
		name: string,
		parent: string,
		attention: "working" | "none" | "failed",
		busy: number,
		read = 9,
	) => ({
		row: id(name),
		parent: id(parent),
		attention,
		summary: { run: "idle", busy, answeredAt: 9, main: "1" },
		marks: { [ReadAt.name]: read },
	});
	const counted = (own?: boolean) =>
		countsOf(
			projects,
			[
				session("works", "plugins", "working", 3),
				session("unread", "plugins", "none", 0, 5),
				session("broke", "plugins", "failed", 0, 5),
				session("asks", "area", "none", 0),
				session("rests", "quiet", "none", 0),
			],
			[
				{ workspace: id("asks"), session: id("asks") },
				{ workspace: id("plugins"), session: undefined },
			],
			own,
		);
	const counts = counted();
	assert.deepEqual(counts.get(id("plugins")), { working: 3, waiting: 1, failed: 1, unread: 1 });
	assert.deepEqual(counts.get(id("area")), { working: 3, waiting: 2, failed: 1, unread: 1 });
	assert.equal(counts.get(id("quiet")), undefined);
	// Only its own, where the projects inside it stand below it.
	const own = counted(true);
	assert.deepEqual(own.get(id("plugins")), { working: 3, waiting: 1, failed: 1, unread: 1 });
	assert.deepEqual(own.get(id("area")), { working: 0, waiting: 1, failed: 0, unread: 0 });
});

it("counts nothing but the question of a session without its status", () => {
	const marks = { [ReadAt.name]: 5, "pi.coding.pinned": true };
	const row = { row: id("over"), parent: id("site"), summary: { busy: 2, answeredAt: 9 }, marks };
	for (const attention of ["none", "working", "failed"] as const) {
		const silent = withoutStatus({ ...row, attention });
		assert.equal(markOf(silent), "idle");
		assert.deepEqual(silent.marks, { "pi.coding.pinned": true }, "its other marks stay");
		const site = [{ row: id("site"), parent: id("pi") }];
		assert.equal(countsOf(site, [silent], []).get(id("site")), undefined);
		assert.deepEqual(countsOf(site, [silent], [{ workspace: id("over"), session: id("over") }]).get(id("site")), {
			working: 0,
			waiting: 1,
			failed: 0,
			unread: 0,
		});
	}
});

it("gives six projects six colours, and a newer one changes nobody's", () => {
	const ids = ["01a", "01b", "01c", "01d", "01e", "01f"].map(id);
	const six = colorsOf(ids.toReversed());
	assert.equal(new Set(six.values()).size, 6);
	const seven = colorsOf([id("01g"), ...ids]);
	assert.deepEqual(
		ids.map((project) => seven.get(project)),
		ids.map((project) => six.get(project)),
	);
	assert.ok(seven.has(id("01g")));
});
