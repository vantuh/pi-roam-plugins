// A stand-in for the model and the transcriber, in a home of the tests' own: a model's name in the cache, and a login
// shell whose `node` answers every take with the same words, a moment later. Called before the test's server starts.

import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";

/** From here on every dictation of this process is heard as `words`; the home goes after the file's tests. */
export function hearsAlways(words: string): void {
	const home = mkdtempSync(join(tmpdir(), "vantuh-dictation-test-"));
	after(() => rmSync(home, { recursive: true, force: true }));
	const script = (name: string, text: string) => {
		const path = join(home, name);
		writeFileSync(path, text);
		chmodSync(path, 0o755);
		return path;
	};
	const snapshot = join(home, ".cache/huggingface/hub/models--handy-computer--whisper-test/snapshots/1");
	mkdirSync(snapshot, { recursive: true });
	writeFileSync(join(snapshot, "test.gguf"), "");
	const answers = script(
		"answers.mjs",
		`import { createInterface } from "node:readline";
createInterface({ input: process.stdin }).on("line", (line) =>
	setTimeout(() => console.log(JSON.stringify({ id: JSON.parse(line).id, text: ${JSON.stringify(words)} })), 700));`,
	);
	const node = script("node", `#!/bin/sh\nexec "${process.execPath}" "${answers}"\n`);
	process.env.SHELL = script("shell", `#!/bin/sh\necho "${node}"\n`);
	process.env.HOME = home;
}
