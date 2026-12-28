// The rail's rules without a page: who stands where, and a request's words as one line.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { firstLine } from "../first-line.ts";
import { byNeed, inPlace, type Standing, standingOf } from "../order.ts";

it("puts questions first, then failures, then work, and keeps the order of those alike", () => {
	const rows: [string, Standing][] = [
		["new", "rests"],
		["works", "working"],
		["old", "rests"],
		["broke", "failed"],
		["asks", "asks"],
	];
	assert.deepEqual(
		byNeed(rows, ([, standing]) => standing).map(([name]) => name),
		["asks", "broke", "works", "new", "old"],
	);
});

it("lets a failure go down after a day, and a question count whatever the session does", () => {
	const day = 86_400_000;
	const at = day as EpochMs;
	assert.equal(standingOf(false, "failed", at, day + 1000), "failed");
	assert.equal(standingOf(false, "failed", at, 2 * day), "rests");
	assert.equal(standingOf(true, "working", at, day), "asks");
	assert.equal(standingOf(false, "unread", at, day), "rests");
});

it("keeps rows where they were, one that is new first", () => {
	const id = (row: string) => row;
	assert.deepEqual(inPlace(["c", "a", "new", "b"], ["a", "b", "gone", "c"], id), ["new", "a", "b", "c"]);
});

it("takes a request's first line with words in it, without Markdown's signs", () => {
	assert.equal(firstLine("## Which **one**?\n\nMore"), "Which one?");
	assert.equal(firstLine("---\n\n1. See [the plan](https://x.y/a_b) and `run_all`"), "See the plan and run_all");
	assert.equal(firstLine("  \n"), "");
});
