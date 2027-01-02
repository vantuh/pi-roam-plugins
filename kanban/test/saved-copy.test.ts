// An attachment's copy on the machine: its name fits, and the bytes land.

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { copyName, saveCopy } from "../agents/saved-copy.ts";

const attachment = "0190a0a0-0000-7000-8000-0123456789ab";

it("names a copy after the file, cut to what a machine takes, its extension kept", () => {
	assert.equal(copyName({ attachment, name: "log.txt" }), "456789ab-log.txt");
	assert.equal(copyName({ attachment, name: ".." }), "456789ab-..");
	const long = copyName({ attachment, name: `${"ї".repeat(250)}.png` });
	assert.ok(Buffer.byteLength(long) <= 255 && long.endsWith("ї.png"), long);
});

it("writes the bytes into the session's folder, made when missing", async () => {
	const dir = await mkdtemp(join(tmpdir(), "kanban-"));
	try {
		const env = new NodeExecutionEnv({ cwd: dir });
		const bytes = new Uint8Array([0, 255, 10]);
		const path = await saveCopy(env, join(dir, "uploads", "session"), { attachment, name: "a.bin" }, bytes, context);
		assert.equal(path, join(dir, "uploads", "session", "456789ab-a.bin"));
		assert.deepEqual(new Uint8Array(await readFile(path)), bytes);
	} finally {
		await rm(dir, { recursive: true });
	}
});
