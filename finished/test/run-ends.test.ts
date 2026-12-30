// Which runs count as ended, and how: what the chime, the toast and the push all go by.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { RunEnds, SETTLE_MS } from "../run-ends.ts";

const SESSION = "session" as WorkspaceId;

let told: string[];
let runs: RunEnds;
beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout"] });
	told = [];
	runs = new RunEnds((_session, name, outcome) => told.push(`${name}: ${outcome}`));
});
afterEach(() => mock.timers.reset());

/** The list as it is with the session's main conversation so, and `busy` of its agents at work. */
const row = (run: "idle" | "busy" | "failed" | "stopped", busy = run === "busy" ? 1 : 0) =>
	runs.follow([{ row: SESSION, name: "Fix login", summary: { run, busy } }]);

/** Everything told once nothing works any longer. */
const afterwards = () => {
	mock.timers.tick(SETTLE_MS);
	return told;
};

it("tells of an answer and of a failure, not of a Stop", () => {
	row("busy");
	row("idle");
	assert.deepEqual(afterwards(), ["Fix login: finished"]);
	row("busy");
	row("failed");
	assert.deepEqual(afterwards(), ["Fix login: finished", "Fix login: failed"]);
	row("busy");
	row("stopped");
	assert.equal(afterwards().length, 2);
});

it("waits for the last helper, also after its parent answered or failed", () => {
	row("busy", 2);
	row("idle", 1);
	assert.deepEqual(afterwards(), []);
	row("idle", 0);
	assert.deepEqual(afterwards(), ["Fix login: finished"]);
	row("busy", 2);
	row("failed", 1);
	assert.equal(afterwards().length, 1);
	row("failed", 0);
	assert.deepEqual(afterwards(), ["Fix login: finished", "Fix login: failed"]);
});

it("tells once of a run that goes on within the wait", () => {
	row("busy");
	row("idle");
	mock.timers.tick(SETTLE_MS - 1);
	row("busy");
	assert.deepEqual(afterwards(), []);
	row("idle");
	assert.deepEqual(afterwards(), ["Fix login: finished"]);
});

it("tells nothing of what ended before it looked, and of a session that is gone", () => {
	row("failed");
	assert.deepEqual(afterwards(), []);
	row("busy");
	runs.follow([]);
	assert.deepEqual(afterwards(), []);
});
