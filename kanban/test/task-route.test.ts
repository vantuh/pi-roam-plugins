// A task's link: the board view's piece of the address.

import assert from "node:assert/strict";
import { it } from "node:test";
import { TaskRoute } from "../task/task-route.ts";

it("carries a task's id, and nothing for the board", () => {
	const id = "01a2ae70-faab-704a-b0be-c68676b7c4e4";
	for (const value of [undefined, id])
		assert.deepEqual(TaskRoute.parse(TaskRoute.format(value)), { value, inner: [] });
	assert.equal(TaskRoute.parse(["not a task"]), undefined);
	assert.equal(TaskRoute.parse([id, "more"]), undefined);
});
