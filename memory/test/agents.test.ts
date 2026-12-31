// What a project's agents get of its memory, through the tools and prompts a session really has. The models are scripts;
// everything else is real.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { callAnswer, TEST_MODEL_PROVIDER, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { SystemEntry } from "@earendil-works/pi-roam/v1/worker";
import { repositoryOf } from "../../projects/test/repository.ts";
import { type Changes, ChangesEntry } from "../contract.ts";
import { READ_TOOL, REMEMBER_TOOL } from "../tools.ts";
import { add, Places } from "./world.ts";

const repository = await repositoryOf(["memory"]);
after(() => repository.remove());

let server: TestServer;
let w: Places;
let project: WorkspaceId;
beforeEach(async () => {
	server = await testServer({ plugins: [repository.root, TEST_MODEL_PROVIDER] }, context);
	w = await Places.on(server);
	project = await w.project("Site");
});
afterEach(() => server?.close(context));

/** Each index the instructions gave the model, and each change it was told of, in order; without the dates. */
async function told(session: SessionId): Promise<(string[] | Changes)[]> {
	const undated = (line: string) => line.replace(/ \(updated .*/, "").replace(/^- /, "");
	return (await w.read(session)).flatMap((entry): (string[] | Changes)[] => {
		if (ChangesEntry.is(entry)) {
			const { changed, gone } = entry.data as Changes;
			return [{ changed: changed.map(undated), gone }];
		}
		const [message] = SystemEntry.is(entry) ? (entry.model ?? []) : [];
		const index = message?.role === "system" ? message.sections?.project_memory : undefined;
		return typeof index === "string"
			? [
					index
						.split("\n")
						.filter((line) => /^[-(]/.test(line))
						.map(undated),
				]
			: [];
	});
}

it("an agent writes a note and reads one whole; others learn of it with their next message, once", async () => {
	const memory = await w.memory(project);
	const script = [
		"First.",
		callAnswer(REMEMBER_TOOL, { ops: [add("tabs", "Tabs, not spaces")] }),
		callAnswer(READ_TOOL, { slugs: ["tabs"] }),
		"Second.",
	];
	const writer = await w.session(project, "Writer", script);
	const reader = await w.session(project, "Reader", ["One.", "Two.", "Three.", "Four."]);
	await w.say(writer, "Hello", /First/);
	await w.say(reader, "Hello", /One/);
	assert.deepEqual(await told(reader), [["(nothing yet)"]]);
	await w.say(writer, "Remember: tabs, not spaces", /Second/);
	assert.match(JSON.stringify(await w.read(writer)), /Memory: added tabs\.[\s\S]*All of tabs\./);
	await w.say(reader, "And now?", /Two/);
	const learnt = { changed: ["tabs [fact]: Tabs, not spaces"], gone: [] };
	assert.deepEqual(await told(reader), [["(nothing yet)"], learnt]);
	await w.say(reader, "And now?", /Three/);
	assert.deepEqual(await told(reader), [["(nothing yet)"], learnt], "nothing new, nothing told");
	await w.remember(writer, memory, { op: "delete", slug: "tabs" });
	await w.say(reader, "And now?", /Four/);
	assert.deepEqual(await told(reader), [["(nothing yet)"], learnt, { changed: [], gone: ["tabs"] }]);
	// A new session starts from what is there now.
	await w.remember(writer, memory, add("phone"));
	const late = await w.session(project, "Late", ["Here."]);
	await w.say(late, "Hello", /Here/);
	assert.deepEqual(await told(late), [["phone [fact]: Note phone"]]);
});

it("a subagent can't write, and a session of a project below or of one without a memory hears nothing", async () => {
	const memory = await w.memory(project);
	const helper = await w.model("Helper", [callAnswer(REMEMBER_TOOL, { ops: [add("by-helper")] }), "Tried."]);
	const spawn = `return await tools.pi__subagents__tools__spawn({ name: "h", task: "Remember it", wait: true, model: ${JSON.stringify(helper)} });`;
	const session = await w.session(project, "One", [callAnswer("codemode", { code: spawn }), "It tried."]);
	await w.say(session, "Go", /It tried/);
	assert.match(JSON.stringify(await w.read(session)), /Tried\./, "the helper ran");
	await w.asAgent(session, memory, async (ref) => assert.deepEqual(ref.notes!.value, []));

	await w.remember(session, memory, add("tabs"));
	for (const place of [await w.project("Docs", project), await w.project("Other")]) {
		const other = await w.session(place, "Other", ["Hello."]);
		await w.say(other, "Hello", /Hello/);
		assert.doesNotMatch(JSON.stringify(await w.read(other)), /project_memory|vantuh__memory|Note tabs/);
	}
});
