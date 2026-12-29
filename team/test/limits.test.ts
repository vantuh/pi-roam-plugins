// The time limits of a check or a setup command, with a clock that the test moves on.

import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { it, mock } from "node:test";
import { runCommand } from "../landing/run.ts";

const MINUTE = 60_000;

it("a command that prints nothing for ten minutes is stopped", async () => {
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		const ran = runCommand("sleep 30", { cwd: tmpdir(), signal: undefined });
		mock.timers.tick(10 * MINUTE);
		assert.deepEqual(await ran, { ok: false, why: "no output for 10 minutes", output: "" });
	} finally {
		mock.timers.reset();
	}
});
