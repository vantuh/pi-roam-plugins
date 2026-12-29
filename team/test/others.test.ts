// The sidebar's rules without a page: whose session is whose, and the one mark for what is folded away.

import assert from "node:assert/strict";
import { it } from "node:test";
import { loudest, splitByTeam } from "../others.ts";

const rows = ["chat", "task-2", "main", "older", "task-1"].map((workspace) => ({ workspace }));
const split = (main: string | null, ...tasks: string[]) => {
	const { team, others } = splitByTeam(
		rows,
		main,
		tasks.map((session) => ({ session })),
	);
	return [team, others].map((part) => part.map(({ workspace }) => workspace));
};

it("puts Main first, then the coordinators, and keeps the rail's order otherwise", () => {
	assert.deepEqual(split("main", "task-1", "task-2"), [
		["main", "task-2", "task-1"],
		["chat", "older"],
	]);
});

it("loses no session: one that isn't surely the team's is an other", () => {
	// Main is pinned (the rail leaves it out) or gone, a task has no session yet, another's is archived.
	assert.deepEqual(split("elsewhere", "", "archived", "task-1"), [["task-1"], ["chat", "task-2", "main", "older"]]);
	assert.deepEqual(split(null), [[], ["chat", "task-2", "main", "older", "task-1"]]);
});

it("shows of several statuses the one that asks for a look", () => {
	assert.equal(loudest(["idle", "working", "unread"]), "unread");
	assert.equal(loudest(["unread", "failed", "working"]), "failed");
	assert.equal(loudest(["idle", "working"]), "working");
	assert.equal(loudest([]), "idle");
});
