// The sidebar's rules without a page: who stands where, and the one mark for what is folded away.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { TaskState } from "../contract.ts";
import { groupSessions, mostUrgent } from "../sidebar/tree.ts";

const rows = ["chat", "task-2", "main", "older", "task-1"].map((workspace) => ({ workspace }));
const names = (part: readonly { workspace: string }[]) => part.map(({ workspace }) => workspace).join(" ");
const tree = (main: string | null, states: Record<string, TaskState>) => {
	const found = groupSessions(
		rows,
		main,
		Object.entries(states).map(([session, state]) => ({ session, state })),
	);
	return [found.main?.workspace, names(found.atWork), names(found.finished), names(found.others)];
};

it("puts coordinators under Main, each group in the rail's order", () => {
	assert.deepEqual(tree("main", { "task-1": "working", "task-2": "asking" }), [
		"main",
		"task-2 task-1",
		"",
		"chat older",
	]);
});

it("puts a task that is over, however it ended, with the finished", () => {
	for (const state of ["landed", "closed", "failed"] as const)
		assert.deepEqual(tree("main", { "task-1": state, "task-2": "queued" }), [
			"main",
			"task-2",
			"task-1",
			"chat older",
		]);
});

it("says that all landed only when they did", () => {
	const landed = (...states: TaskState[]) =>
		groupSessions(
			rows,
			"main",
			states.map((state, at) => ({ session: `task-${at + 1}`, state })),
		).allLanded;
	assert.equal(landed("landed", "landed"), true);
	assert.equal(landed("landed", "working"), true);
	assert.equal(landed("landed", "closed"), false);
	assert.equal(landed("failed"), false);
});

it("loses no session: one that isn't surely the team's is an other", () => {
	// Main is pinned (the rail leaves it out) or gone, a task has no session yet, another's is archived.
	assert.deepEqual(tree("elsewhere", { "": "starting", archived: "landed", "task-1": "working" }), [
		undefined,
		"task-1",
		"",
		"chat task-2 main older",
	]);
	assert.deepEqual(tree(null, {}), [undefined, "", "", "chat task-2 main older task-1"]);
});

it("shows of several statuses the one that asks for a look", () => {
	assert.equal(mostUrgent(["idle", "working", "unread"]), "unread");
	assert.equal(mostUrgent(["unread", "failed", "working"]), "failed");
	assert.equal(mostUrgent(["idle", "working"]), "working");
	assert.equal(mostUrgent([]), "idle");
});
