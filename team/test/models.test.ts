// Which model each part of the team runs on: changed one role at a time, taken by what starts afterwards, and chosen on
// the Team page. The page's part runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context, idOf, type SessionId, withTicks } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
} from "@earendil-works/pi-roam/v1/testing";
import type { ModelRole, SettingsChange } from "../contract.ts";
import { thingsIn } from "../sessions/sessions.ts";
import { PLUGINS, World } from "./world.ts";

let w: World;
let p: OpenedPage | undefined;
afterEach(async () => {
	await p?.close(context);
	p = undefined;
	await w?.close();
});

/** A model of a provider that isn't there any more. */
const GONE = { provider: "gone" as ProviderId, model: "gone-1" as ModelId, thinking: "high" } as const;

const choose = (models: SettingsChange["models"]) => w.asMe((ref, ctx) => ref.change!({ change: { models } }, ctx));
const settings = () => w.asMe(async (ref) => ref.settings!.value);
const thinking = (choice: ModelChoice, level: ModelChoice["thinking"]): ModelChoice => ({
	...choice,
	model: "faux-thinking" as ModelId,
	thinking: level,
});

it("change by role, from two places at once, and go back to none", async () => {
	w = await new World().open({}, { checks: ["true"], models: { reviewer: null } });
	const [mine, mains] = [await w.model("Mine"), await w.model("Main's")];
	const before = await settings();
	await Promise.all([
		choose({ scout: mine }),
		w.as(w.main, (ref, ctx) => ref.configure!({ change: { models: { tester: mains } } }, ctx)),
	]);
	assert.deepEqual(await settings(), { ...before, models: { ...before.models, scout: mine, tester: mains } });
	await choose({ scout: null });
	assert.deepEqual(await settings(), { ...before, models: { ...before.models, tester: mains } });
	const viewer = await person(w.server, { name: "Viewer", in: [w.project], role: "viewer" }, context);
	await w.server.host.root(async (ctx) => assert.equal((await w.held(w.project, ctx)).change, undefined), context, {
		principal: viewer,
	});
});

/** The newest final answers of a session's own agent that say `words`. */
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

/** The models of a session's subagents, by name; a scout is archived once it has answered. */
const helpers = (session: SessionId) =>
	w.root(async (ctx) => {
		const [row] = await thingsIn(session, AgentKind.name, ctx);
		const agent = withTicks(
			await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! }),
			"read",
		)!;
		const lists = await Promise.all([agent.subagents.watch(ctx), agent.archivedSubagents.watch(ctx)]);
		await Promise.all(lists.map((list) => list.stop()));
		return Object.fromEntries(lists.flatMap((list) => list.value.rows.map(({ name, model }) => [name, model])));
	});

/** A coordinator's step: starts a helper as its instructions say, and answers what came of it. */
const spawn = (name: string, role: ModelRole) =>
	callAnswer("codemode", {
		code: `return await tools.pi__subagents__tools__spawn({ name: "${name}", wait: true, ...await tools.vantuh__team__team__role({ role: "${role}", task: "Look." }) });`,
	});

it("reach the helpers started after the choice; one without a choice runs on its starter's", async () => {
	w = await new World().open({ coordinator: [spawn("look", "scout"), spawn("build", "worker"), "Both are back."] });
	const scout = await w.model("Scout", ["Seen."]);
	await choose({ scout });
	const { session } = await w.started("Look");
	await said(session, /Both are back/);
	const { coordinator } = (await settings()).models;
	assert.deepEqual(await helpers(session), { look: scout, build: coordinator });
});

const role = (name: ModelRole) => `[data-team-model="${name}"]`;
/** Waits until the row of `name` says `words`. */
const says = (name: ModelRole, words: string) =>
	p!.browser.wait(`document.querySelector('${role(name)}').textContent.includes(${JSON.stringify(words)})`);
/** Presses the button of `name`'s row that is marked `trigger`, and then what `item` marks in the list it opens. */
async function pick(name: ModelRole, trigger: "model-trigger" | "thinking", item: string): Promise<void> {
	await p!.browser.click(`${role(name)} [data-providers-${trigger}]`);
	await p!.browser.settled(item);
	await p!.browser.click(item);
}
/** A picture of the part in each scheme, when `TEAM_PICTURES` names a folder. */
async function pictures(name: string): Promise<void> {
	const folder = process.env.TEAM_PICTURES;
	if (folder === undefined) return;
	await p!.browser.evaluate(`document.querySelector('${role("main")}').closest("section").scrollIntoView()`);
	for (const scheme of ["light", "dark"] as const) {
		await p!.browser.colorScheme(scheme);
		await p!.browser.screenshot(`${folder}/models-${name}-${scheme}.png`);
	}
}

/** The Team page, for `as`. */
async function teamPage(as: "owner" | "guest", change: SettingsChange, viewport = DESKTOP): Promise<void> {
	p = await openPage(
		{
			plugins: PLUGINS,
			viewport,
			as: async (server) => {
				const me = await owner(server, context);
				w = await new World().open({}, change, { server, as: me });
				return as === "owner" ? me : person(server, { name: "Guest", in: [w.project], role: "viewer" }, context);
			},
		},
		context,
	);
	await p.open(`/at/w/${w.project}/t/${w.team}`);
	await p.browser.wait(`document.querySelector('${role("designer")}') !== null`);
}

const NONE = { models: { coordinator: null, reviewer: null } };
for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`are chosen and taken back on the page, on a ${name}`, { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
		await teamPage("owner", NONE, viewport);
		await says("main", "Main runs on faux-1 now");
		await says("coordinator", "Takes the project's: faux-1");
		await says("scout", "Takes the model of whoever starts it");
		await pictures(`${name}-none`);

		// What is typed above and not saved yet stays while a model is saved.
		await p!.browser.type("[data-team-screen] textarea", "npm test");
		await pick("scout", "model-trigger", '[data-providers-model="faux-thinking"]');
		await pick("scout", "thinking", '[data-providers-level="high"]');
		await says("scout", "high");
		const scout = (await saved("scout", ({ thinking }) => thinking === "high"))!;
		assert.equal(scout.model, "faux-thinking");
		assert.equal(
			await p!.browser.evaluate(`document.querySelector("[data-team-screen] textarea").value`),
			"npm test",
		);

		// Main sets another role meanwhile, and one role's model is gone.
		const tester = thinking(await w.model("A provider with a long name"), "low");
		await w.as(w.main, (ref, ctx) => ref.configure!({ change: { models: { tester, worker: GONE } } }, ctx));
		await says("tester", "(A provider with a long name)");
		await says("worker", "Not available here");
		await pictures(`${name}-chosen`);
		await pick("worker", "model-trigger", '[data-providers-model="faux-1"]');
		await saved("worker", ({ model }) => model === "faux-1");
		await p!.browser.click(`${role("scout")} [data-providers-model-trigger]`);
		await p!.browser.settled("[data-providers-models]");
		await pictures(`${name}-list`);
		await p!.browser.click("[data-providers-no-model]");
		await says("scout", "Takes the model of whoever starts it");
		assert.deepEqual(Object.keys((await settings()).models).sort(), ["tester", "worker"]);
		assert.deepEqual((await settings()).models.tester, tester);
	});

/** The stored model of `name` once it is as `is` says. */
async function saved(name: ModelRole, is: (choice: ModelChoice) => boolean): Promise<ModelChoice> {
	for (let tries = 0; tries < 100; tries++) {
		const choice = (await settings()).models[name];
		if (choice !== undefined && is(choice)) return choice;
		await sleep(50);
	}
	throw new Error(`never saved: ${JSON.stringify((await settings()).models)}`);
}

it("are only shown to who can't change the team", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	await teamPage("guest", { models: { reviewer: null, worker: GONE } });
	await says("coordinator", "faux-1");
	await says("worker", "gone-1");
	await says("scout", "Takes the model of whoever starts it");
	assert.equal(await p!.browser.evaluate(`document.querySelectorAll("[data-team-model] button").length`), 0);
	await pictures("guest");
});
