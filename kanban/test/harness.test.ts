// The board kind on a real worker with a faux model: no tools and no section until a board reaches the session, then
// the agent adds and moves tasks from a script, reads the open ones in its prompt and what is attached to one.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { BoardKind } from "../contract.ts";
import { attachFile } from "../transfer.ts";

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

it("gives nothing without a board, then tools and the open tasks once one reaches the session", async () => {
	h.respond([fauxAssistantMessage([fauxText("Nothing here.")])]);
	assert.equal((await h.ask("Anything?", context)).status, "done");
	assert.equal(h.sections().get("kanban"), undefined, "no board, no section");

	const { thing: board } = await t.host.root(
		async (ctx) =>
			makeThing(
				await ctx.get(Things, {}),
				BoardKind,
				{ workspace: h.workspace, name: "Board", input: {}, by: { kind: "system", as: "owner" } },
				ctx,
			),
		context,
	);
	await h.held(board, () => true, context);

	h.respond([
		fauxAssistantMessage(
			[
				script(
					`const { task } = await tools.vantuh__kanban__board__add({ board: "${board}", title: "Fix login", description: "500 on submit" }); ` +
						`await tools.vantuh__kanban__board__add({ board: "${board}", title: "Old one", column: "done" }); ` +
						`await tools.vantuh__kanban__board__update({ board: "${board}", task, column: "doing" }); ` +
						`return { task, ...(await tools.vantuh__kanban__board__read({ board: "${board}", task })) };`,
				),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Added.")]),
	]);
	assert.equal((await h.ask("Add a task.", context)).status, "done");
	const made = resultOf(0);
	assert.deepEqual([made.title, made.column, made.markdown, made.version], ["Fix login", "doing", "500 on submit", 0]);

	h.respond([fauxAssistantMessage([fauxText("Seen.")])]);
	assert.equal((await h.ask("What is open?", context)).status, "done");
	const section = h.sections().get("kanban");
	assert.ok(section !== undefined, "the board's section is in the prompt");
	assert.match(section, new RegExp(`- Fix login \\(task ${made.task}; doing\\)`));
	assert.match(section, /1 open, 1 done/);
	assert.doesNotMatch(section, /Old one/);

	await t.host.root(
		async (ctx) => {
			const ref = await ctx.get(BoardKind.contract, { workspace: h.workspace, thing: board });
			await attachFile(
				{ attach: ref.attach!, append: ref.append!, detach: ref.detach! },
				made.task,
				new File(["trace"], "log.txt", { type: "text/plain" }),
				ctx,
			);
		},
		context,
		{ principal: await owner(t, context) },
	);
	const read = `const { attachments } = await tools.vantuh__kanban__board__read({ board: "${board}", task: "${made.task}" }); `;
	h.respond([
		fauxAssistantMessage([script(`${read} return { attachments };`)], { stopReason: "toolUse" }),
		fauxAssistantMessage(
			[
				script(
					`${read} return await tools.vantuh__kanban__board__attachment({ board: "${board}", attachment: attachments[0].attachment });`,
				),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Read.")]),
	]);
	assert.equal((await h.ask("What is attached?", context)).status, "done");
	const texts = h.results().map(({ text }) => text);
	const { attachments } = JSON.parse(texts.at(-2)!.slice(texts.at(-2)!.indexOf("{")));
	assert.deepEqual([attachments[0].name, attachments[0].type, attachments[0].size], ["log.txt", "text/plain", 5]);
	assert.match(texts.at(-1)!, /needs a machine/, "this harness works on none");
});
