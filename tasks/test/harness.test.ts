// The task kind's tools run by an agent on a faux model through a real worker, and the open tasks section it reads.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

const script = (code: string) => fauxToolCall("codemode", { code });
const resultOf = (index: number) => {
	const text = h.results()[index]!.text;
	return JSON.parse(text.slice(text.indexOf("{")));
};

it("makes, updates and reads a task from a script, and lists the open ones in its prompt", async () => {
	h.respond([
		fauxAssistantMessage(
			[
				script(
					'const { task } = await tools.vantuh__tasks__task__make({ name: "Fix login", priority: "high", description: "500 on submit" }); ' +
						'await tools.vantuh__tasks__task__update({ task, status: "research" }); ' +
						"return { task, ...(await tools.vantuh__tasks__task__read({ task })) };",
				),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Made.")]),
	]);
	assert.equal((await h.ask("Make a task.", context)).status, "done");
	const made = resultOf(0);
	assert.deepEqual([made.status, made.priority, made.markdown], ["research", "high", "500 on submit"]);

	h.respond([fauxAssistantMessage([fauxText("Seen.")])]);
	assert.equal((await h.ask("What is open?", context)).status, "done");
	const section = h.sections().get("tasks");
	assert.ok(section !== undefined, "the open tasks section is in the prompt");
	assert.match(section, new RegExp(`- Fix login \\(task ${made.task}; research, high\\)`));

	h.respond([
		fauxAssistantMessage(
			[script(`await tools.vantuh__tasks__task__update({ task: "${made.task}", status: "done" }); return {};`)],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await h.ask("Close it.", context)).status, "done");
	h.respond([fauxAssistantMessage([fauxText("Nothing.")])]);
	assert.equal((await h.ask("What is open now?", context)).status, "done");
	assert.equal(h.sections().get("tasks"), undefined, "a done task leaves the section");
});
