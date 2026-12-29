// The team's agents by themselves: Main's script starts a task, its coordinator's edits, has a reviewer read it and submits,
// all through the tools and prompts a session really gets. The models are scripts; everything else is real.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type SessionId, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { git, World } from "./world.ts";

let w: World;
afterEach(() => w?.close());

/** Main's or a coordinator's newest final answer that says `words`. */
async function said(session: SessionId, words: RegExp): Promise<string> {
	let last: unknown;
	for (let tries = 0; tries < 300; tries++) {
		const { answers } = await w.root(async (ctx) =>
			(await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx),
		);
		last = answers;
		const found = answers.find(({ text }) => words.test(text));
		if (found !== undefined) return found.text;
		await sleep(100);
	}
	throw new Error(`never said ${words}: ${JSON.stringify(last)}`);
}

/** All the models of `session`'s main conversation read. */
function readBy(session: SessionId): Promise<string> {
	return w.root(async (ctx) => {
		const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
		return JSON.stringify((await feed.entries({ limit: 100, order: "ascending" }, ctx)).items);
	});
}

const T = "tools.vantuh__team__team__";

it("take a person's wish to a commit on main, reviewed and agreed to", async () => {
	w = await new World().open({
		main: [
			callAnswer("write", { path: "app.js", content: "by Main" }),
			callAnswer("codemode", {
				code: `return await ${T}start({ title: "Set a to 2", prompt: "Set a to 2 in app.js." });`,
			}),
			"Started: Set a to 2.",
			"It landed.",
		],
		coordinator: [
			callAnswer("bash", { command: "echo 'export const a = 2;' > app.js && git commit -qam 'set a'" }),
			callAnswer("vantuh__team__team__submit", { message: "feat: set a to 2", summary: "a is 2." }),
			callAnswer("codemode", {
				code: `return await tools.pi__subagents__tools__spawn({ name: "review-1", wait: true, ...await ${T}role({ role: "reviewer", task: "Review main..HEAD." }) });`,
			}),
			callAnswer("vantuh__team__team__submit", { message: "feat: set a to 2", summary: "a is 2." }),
			"Submitted.",
		],
		reviewer: [callAnswer("vantuh__team__team__verdict", { commit: "HEAD", findings: [] }), "No findings."],
	});
	await w.root(async (ctx) =>
		(await ctx.get(SessionControl, { session: w.main })).send(
			{
				text: "Set a to 2, please.",
				author: { kind: "person", person: w.me.person, name: "Me" },
				requestId: "wish",
				whenBusy: "followUp",
			},
			ctx,
		),
	);
	await said(w.main, /Started/);
	const { input } = await w.answer(true);
	assert.equal(input.summary, "a is 2.");
	await w.task("landed", ({ state }) => state === "landed");
	await said(w.main, /It landed/);
	const main = await readBy(w.main);
	assert.match(main, /You are Main/);
	assert.match(main, /Main edits no files/, "its write was refused");
	assert.match(main, /<now>[\s\S]*Coordinators at work: none\.[\s\S]*landed on main as/, "told how things stand");
	const coordinator = await readBy((await w.tasks())[0]!.session);
	assert.match(coordinator, /This session is the task \\"Set a to 2\\", on the git branch team\/set-a-to-2/);
	assert.match(coordinator, /code changed and nobody reviewed it/, "its first submission was refused");
	assert.equal(git(w.repo, "log", "--format=%s"), "feat: set a to 2\nfirst");
	assert.equal(git(w.repo, "show", "main:app.js"), "export const a = 2;");
});
