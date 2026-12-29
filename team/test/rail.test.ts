// The sidebar of a project with a team in a browser: Main, the coordinators, the rest in "Other sessions"; alone and
// beside the other plugins that draw around the same rail, as only one replacement of it stands at a time.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import {
	type Attention,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	Question,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
	thingsStore,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../attention/test/repository.ts";
import { World } from "./world.ts";

const BESIDE = [["team"], ["team", "projects"], ["team", "attention"], ["team", "projects", "attention"]];
const ALL = ["projects", "attention", "rail-keys", "theme"];
const repositories = new Map<string, Awaited<ReturnType<typeof repositoryOf>>>();
after(async () => {
	for (const repository of repositories.values()) await repository.remove();
});

let p: OpenedPage;
let w: World;
const sessions = new Map<string, WorkspaceId>();
afterEach(async () => {
	await p?.close(context);
	await w?.close();
});

type Look = { readonly viewport?: Viewport; readonly colorScheme?: "light" | "dark" };

/** A project with a team, two tasks and two other sessions, one project below it, and one without a team. */
async function open(plugins: readonly string[], look: Look = {}, as?: "guest"): Promise<void> {
	const key = plugins.join();
	const repository =
		repositories.get(key) ??
		(await repositoryOf(
			plugins,
			["projects"].filter((name) => !plugins.includes(name)),
		));
	repositories.set(key, repository);
	p = await openPage(
		{
			plugins: [repository.root, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			...look,
			as: async (server) => {
				const me = await owner(server, context);
				w = await new World().open({}, {}, { server, as: me });
				return as === "guest" ? person(server, { name: "Guest", in: [w.project], role: "viewer" }, context) : me;
			},
		},
		context,
	);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: w.me.person } as const;
	const input = { folder: p.server.home };
	await things.makeWorkspace({ kind: Project.name, name: "Docs", workspace: w.project, input, by }, context);
	const plain = await things.makeWorkspace(
		{ kind: Project.name, name: "Plain", workspace: things.pi, input, by },
		context,
	);
	for (const [name, workspace] of [
		["Old chat", w.project],
		["New chat", w.project],
		["No team", plain],
	] as const)
		sessions.set(
			name,
			await things.makeWorkspace({ kind: SessionWorkspace.name, name, workspace, input: {}, by }, context),
		);
	sessions.set("Main", w.main);
	sessions.set("Fix it", (await w.started("Fix it")).session);
	const now = Date.now();
	for (const [at, name] of ["Main", "Old chat", "Fix it", "New chat"].entries())
		await facts(name, "none", now - (4 - at) * 60_000);
}

/** Shows a session's row as its plugin would. */
async function facts(name: string, attention: Attention, touchedAt = Date.now()): Promise<void> {
	const things = await p.server.host.get(Things, {}, context);
	const run = attention === "working" ? "busy" : "idle";
	const summary = { run, busy: 0, answeredAt: 0 as EpochMs, main: "1" as ConversationKey } as const;
	const row = sessions.get(name)!;
	await setRowFacts(things, SessionWorkspace, { row, touchedAt: touchedAt as EpochMs, attention, summary }, context);
}

const show = (name: string) => p.open(`/at/w/${sessions.get(name)}?app=${CodingApp}`);
const GROUP = "[data-vantuh-other-sessions]";
/** Every row of the project's level, top to bottom; what a group holds in brackets after it. */
const ROWS = () => `(() => {
	const rows = (list) => [...list.children].map((item) => {
		const name = item.querySelector("[data-coding-row-name], ${GROUP} > span:nth-of-type(2)")?.textContent;
		const below = item.querySelector("[data-coding-level] > ul");
		return below === null ? name : name + " [" + rows(below) + "]";
	}).join(", ");
	const level = document.querySelector('[data-coding-level="${w.project}"] > ul');
	return level === null ? "" : rows(level);
})()`;

async function rows(wanted: string): Promise<void> {
	let shown = "";
	for (let tries = 0; tries < 100 && shown !== wanted; tries++) {
		shown = await p.browser.evaluate<string>(ROWS());
		if (shown !== wanted) await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.equal(shown, wanted);
}

/** A picture to look at, when `TEAM_PICTURES` names a folder. */
async function picture(name: string): Promise<void> {
	const folder = process.env.TEAM_PICTURES;
	if (folder === undefined) return;
	// A working mark never stops moving.
	await p.browser.wait(`!document.getAnimations().some((each) => each instanceof CSSTransition)`);
	await p.browser.screenshot(`${folder}/${name}.png`);
}

for (const plugins of BESIDE)
	it(`groups the other sessions with ${plugins.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(plugins);
		await show("Main");
		await rows("Team, Main, Fix it, Other sessions, Docs");
		await p.browser.click(GROUP);
		await rows("Team, Main, Fix it, Other sessions [New chat, Old chat], Docs");
		await p.browser.click(`[data-coding-row="${sessions.get("Old chat")}"]`);
		await p.browser.wait(`location.pathname.endsWith("/${sessions.get("Old chat")}")`);
		await p.browser.reload();
		await rows("Team, Main, Fix it, Other sessions [New chat, Old chat], Docs");

		// Folded, the session the page is on still shows, also when its address is opened anew.
		await p.browser.click(GROUP);
		await rows("Team, Main, Fix it, Other sessions [Old chat], Docs");
		await p.browser.reload();
		await rows("Team, Main, Fix it, Other sessions [Old chat], Docs");
		await show("New chat");
		await rows("Team, Main, Fix it, Other sessions [New chat], Docs");

		// What is folded away says that it wants something; the row that shows says so itself.
		await facts("New chat", "working");
		await p.browser.wait(`document.querySelector('[data-session-mark="working"]') !== null`);
		assert.equal(await p.browser.evaluate(`document.querySelector('${GROUP} [data-session-mark]')`), null);
		await show("Main");
		await p.browser.wait(`document.querySelector('${GROUP} [data-session-mark="working"]') !== null`);
		await rows("Team, Main, Fix it, Other sessions, Docs");

		// A project without a team keeps Pi's own list.
		await show("No team");
		await p.browser.wait(`document.querySelector('[data-coding-row="${sessions.get("No team")}"]') !== null`);
		assert.equal(await p.browser.evaluate(`document.querySelector('${GROUP}')`), null);
	});

for (const plugins of BESIDE)
	it(`says once where a question waits with ${plugins.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(plugins);
		await show("Main");
		const asked = { input: { question: "Merge it?" }, why: "" };
		for (const name of ["Main", "Old chat"])
			await agentAsks(p.server.host, sessionOf(sessions.get(name)!), Question, asked, context);
		const ambers = (...wanted: string[]) =>
			p.browser.wait(`[...document.querySelectorAll('[data-coding-level="${w.project}"] > ul > li *')]
				.filter((each) => getComputedStyle(each).backgroundColor === "rgb(251, 185, 26)")
				.map((each) => each.closest("li").querySelector("[data-coding-row-name], ${GROUP} > span:nth-of-type(2)"))
				.map((name) => name.textContent).join() === "${wanted.join()}"`);
		await ambers("Main", "Other sessions");
		// Unfolded, the session's own row says it in the group's stead.
		await p.browser.click(GROUP);
		await ambers("Main", "Old chat");
	});

it("steps with the arrow keys through the sessions that show", { skip: BROWSER_SKIP }, async () => {
	await open(["team", ...ALL]);
	await show("Main");
	await rows("Team, Main, Fix it, Other sessions, Docs");
	const at = async (name: string, key?: string) => {
		if (key !== undefined)
			for (const type of ["keyDown", "keyUp"]) await p.browser.call("Input.dispatchKeyEvent", { type, key });
		await p.browser.wait(`document.activeElement?.getAttribute("data-coding-row") === "${sessions.get(name)}"`);
	};
	await p.browser.evaluate(`document.querySelector('[data-coding-row="${w.main}"]').focus()`);
	await at("Fix it", "End");
	await p.browser.click(GROUP);
	await p.browser.evaluate(`document.querySelector('[data-coding-row="${w.main}"]').focus()`);
	await at("Fix it", "ArrowDown");
	await at("New chat", "ArrowDown");
	await at("Old chat", "ArrowDown");
	await at("Main", "Home");
});

it("renames the session that shows in the folded group at a double click", { skip: BROWSER_SKIP }, async () => {
	await open(["team"]);
	await show("Old chat");
	await rows("Team, Main, Fix it, Other sessions [Old chat], Docs");
	const row = `[data-coding-row="${sessions.get("Old chat")}"]`;
	await p.browser.settled(row);
	const { x, y, width, height } = await p.browser.box(row);
	const at = { x: x + width / 2, y: y + height / 2, button: "left", buttons: 1 };
	for (const clickCount of [1, 2])
		for (const type of ["mousePressed", "mouseReleased"])
			await p.browser.call("Input.dispatchMouseEvent", { type, ...at, clickCount });
	await p.browser.wait(`document.activeElement?.matches('${GROUP} ~ * input')`);
});

it("shows someone let in to the project alone a list with every session", { skip: BROWSER_SKIP }, async () => {
	await open(["team"], {}, "guest");
	await show("Main");
	await rows("Team, New chat, Fix it, Old chat, Main, Docs");
});

const LOOKS = [
	["desktop-dark", { colorScheme: "dark" }],
	["desktop-light", { colorScheme: "light" }],
	["phone-dark", { colorScheme: "dark", viewport: PHONE }],
	["phone-light", { colorScheme: "light", viewport: PHONE }],
] as const;
for (const [name, look] of process.env.TEAM_PICTURES === undefined ? [] : LOOKS)
	it(`pictures: ${name}`, { skip: BROWSER_SKIP }, async () => {
		await open(["team", ...ALL], look);
		await show("Main");
		if ("viewport" in look) await p.browser.click("[data-coding-rail-open]");
		await facts("New chat", "working");
		await rows("Team, Main, Fix it, Other sessions, Docs");
		await picture(`${name}-folded`);
		await p.browser.click(GROUP);
		await rows("Team, Main, Fix it, Other sessions [New chat, Old chat], Docs");
		await picture(`${name}-open`);
	});
