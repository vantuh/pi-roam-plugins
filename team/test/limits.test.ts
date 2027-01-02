// What ends or fails a check or a setup command: its time limits, with a clock that the test moves on, and the parts of a
// pipe, in this machine's own bash.

import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { it, mock } from "node:test";
import { runCommand } from "../landing/run.ts";

const MINUTE = 60_000;
const start = (command: string) => runCommand(command, { cwd: tmpdir(), signal: undefined });

it("a command that prints nothing for ten minutes is stopped", async () => {
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		// In bash's place: a bash that outlives its `sleep` for a moment says "Terminated", which may stand in the output.
		const ran = start("exec sleep 30");
		mock.timers.tick(10 * MINUTE);
		assert.deepEqual(await ran, { ok: false, why: "no output for 10 minutes", output: "" });
	} finally {
		mock.timers.reset();
	}
});

it("a command fails by a part before its last pipe, and says so", async () => {
	const ran = await start("sh -c 'echo 3 failed; exit 7' | tail -1");
	assert.deepEqual({ ok: ran.ok, why: ran.why }, { ok: false, why: "exit 7" });
	assert.match(ran.output, /^3 failed\nA part before a pipe failed \(exit 7\)/);
	for (const command of ["false", "false | tail -1", "set -eu; false | tail -1 # the end", "true | false | cat"])
		assert.equal((await start(command)).ok, false, command);
});

it("a command that succeeds still does, whatever a reader left unread or an `if` asked", async () => {
	for (const command of [
		"true",
		"yes | head -1",
		"yes | head -1 && echo done",
		"{ false || true; } | tail -1",
		"! grep -q nobody-has-this /etc/hosts",
		"if false | grep -q x; then exit 1; fi",
	]) {
		const ran = await start(command);
		assert.equal(ran.ok, true, `${command}: ${ran.why} ${ran.output}`);
	}
});
