// The sidebar's title and its list in a browser: the project the page is in at any depth, the tree and where its cursor
// starts, a pick that opens the session last seen there, All projects, and the command.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type KindName,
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
	type TestThings,
	thingsStore,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { ProjectsApp } from "../plugin.ts";
import { openDrawer } from "./drawer.ts";
import { repositoryOf } from "./repository.ts";

/** `team` imports from it, and without it doesn't start. */
const BESIDE = ["kanban", "memory", "panes-as-tabs"];

const repositories = new Map<string, Awaited<ReturnType<typeof repositoryOf>>>();
after(async () => {
	for (const repository of repositories.values()) await repository.remove();
});

let p: OpenedPage;
let things: TestThings;
let personal: WorkspaceId;
let plugins: WorkspaceId;
let work: WorkspaceId;
let shop: WorkspaceId;
let docs: WorkspaceId;
let opd: WorkspaceId;
let hub: WorkspaceId;
let fix: WorkspaceId;
let cart: WorkspaceId;
let loose: WorkspaceId;
afterEach(() => p?.close(context));

const make = (kind: KindName, name: string, workspace: WorkspaceId, input: Record<string, string> = {}) =>
	things.makeWorkspace({ kind, name, workspace, input, by: { kind: "person", person: p.as.person } }, context);
const project = (name: string, workspace: WorkspaceId) =>
	make(Project.name, name, workspace, { folder: p.server.home });
const session = (name: string, workspace: WorkspaceId) => make(SessionWorkspace.name, name, workspace);

/** personal > pi-roam-plugins (Fix login), work > shop (Cart), docs and OPD > opd-hub, and a session of no project. */
async function open(
	on: readonly string[] = ["projects"],
	look: { readonly viewport?: Viewport; readonly colorScheme?: "light" | "dark" } = {},
): Promise<void> {
	const key = on.join();
	const repository = repositories.get(key) ?? (await repositoryOf(on, BESIDE));
	repositories.set(key, repository);
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP, ...look }, context);
	things = await thingsStore(p.server.host, context);
	personal = await project("personal", things.pi);
	plugins = await project("pi-roam-plugins", personal);
	work = await project("work", things.pi);
	shop = await project("shop", work);
	docs = await project("docs", work);
	opd = await project("OPD", work);
	hub = await project("opd-hub", opd);
	fix = await session("Fix login", plugins);
	cart = await session("Cart", shop);
	loose = await session("Loose end", things.pi);
}

const TITLE = "[data-vantuh-project]";
const FIELD = "[data-vantuh-projects] input";
const show = (workspace: WorkspaceId) => p.open(`/at/w/${workspace}?app=${CodingApp}`);
const at = (workspace: WorkspaceId) => p.browser.wait(`location.pathname.endsWith("/${workspace}")`);
/** Waits until the sidebar's title and tree are `root`'s ("all": Pi's). */
const sidebar = (root: WorkspaceId | "all") =>
	p.browser.wait(
		`document.querySelector('${TITLE}')?.dataset.vantuhProject === "${root}" && document.querySelector('[data-coding-places]')?.dataset.codingPlaces === "${root === "all" ? things.pi : root}"`,
	);
const focused = (selector: string) => p.browser.wait(`document.activeElement?.matches('${selector}')`);
const closed = () => p.browser.wait(`document.querySelector('[data-vantuh-projects]') === null`);
const choices = () =>
	p.browser.evaluate<string[]>(
		`[...document.querySelectorAll('[data-vantuh-choice]')].map((each) => each.innerText.replaceAll(/\\s*\\n\\s*/g, " "))`,
	);

const highlighted = (choice: string) =>
	p.browser.wait(
		`document.querySelector('[data-vantuh-choice][data-highlighted]')?.dataset.vantuhChoice === "${choice}"`,
	);

const key = (name: "ArrowUp" | "ArrowDown") =>
	p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name });
/** Whether the row stands whole within the list's own scrolling. */
const inView = (choice: string) =>
	p.browser.wait(`(() => {
		const row = document.querySelector('[data-vantuh-choice="${choice}"]');
		const [each, list] = [row, row.closest('[role="listbox"]')].map((it) => it.getBoundingClientRect());
		return each.top >= list.top && each.bottom <= list.bottom;
	})()`);

async function openList(): Promise<void> {
	await p.browser.click(TITLE);
	await focused(FIELD);
}

/** Opens the list, types `query` into its focused field and takes the first one found. */
async function pick(query: string, first: WorkspaceId | "all"): Promise<void> {
	await openList();
	await p.browser.call("Input.insertText", { text: query });
	await highlighted(first);
	await p.browser.enter();
	await closed();
}

/** Picks the command in Pi's command menu. */
async function command(): Promise<void> {
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 4 });
	await p.browser.wait(`document.activeElement?.matches('[role="dialog"] input')`);
	await p.browser.call("Input.insertText", { text: "Switch project" });
	await p.browser.wait(
		`document.querySelector('[role="option"][data-highlighted]')?.innerText.startsWith("Switch project…")`,
	);
	await p.browser.enter();
}

for (const on of [["projects"], ["projects", "team", "theme"]])
	it(`goes to a project by a few letters with ${on.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(on);
		await show(fix);
		// The nearest project above the session, not the one that holds it.
		await sidebar(plugins);
		assert.equal(await p.browser.text(`${TITLE} span:nth-of-type(2)`), "pi-roam-plugins");
		await show(cart);
		await sidebar(shop);

		await openList();
		// The cursor is on the project before, the check on the current one.
		await highlighted(plugins);
		assert.deepEqual(
			await p.browser.evaluate(
				`[...document.querySelectorAll('[data-vantuh-choice][aria-selected="true"]')].map((each) => each.dataset.vantuhChoice)`,
			),
			[shop],
		);
		const tree = [
			"All projects",
			"PE personal",
			"PR pi-roam-plugins in personal",
			"WO work",
			"DO docs in work",
			"OP OPD in work",
			"OH opd-hub in work / OPD",
			"SH shop in work",
		];
		assert.deepEqual(await choices(), tree);
		const lefts = await p.browser.evaluate<number[]>(
			`[...document.querySelectorAll('[data-vantuh-choice] > :first-child')].map((each) => Math.round(each.getBoundingClientRect().left))`,
		);
		const [out, step] = [lefts[0]!, lefts[2]! - lefts[1]!];
		assert.ok(step > 16);
		assert.deepEqual(
			lefts.map((left) => Math.round((left - out) / step)),
			[0, 0, 1, 0, 1, 1, 2, 1],
		);
		// The list stays as it is while it fades.
		await p.browser.evaluate(`(() => {
			window.fading = [];
			const look = () => {
				const list = document.querySelector('[data-vantuh-projects]');
				if (list === null) return;
				window.fading.push(list.querySelectorAll('[data-vantuh-choice]').length);
				requestAnimationFrame(look);
			};
			look();
		})()`);
		await p.browser.escape();
		await closed();
		await focused(TITLE);
		assert.deepEqual(await p.browser.evaluate("[...new Set(window.fading)]"), [8]);

		// Enter alone goes back and forth.
		for (const [before, seen] of [
			[plugins, fix],
			[shop, cart],
			[plugins, fix],
		] as const) {
			await openList();
			await highlighted(before);
			await p.browser.enter();
			await at(seen);
			await sidebar(before);
			await closed();
		}

		// A search keeps those the found ones lie in, for whom the cursor never starts.
		await openList();
		await p.browser.call("Input.insertText", { text: "hub" });
		await highlighted(hub);
		assert.deepEqual(await choices(), ["WO work", "OP OPD in work", "OH opd-hub in work / OPD"]);
		await key("ArrowUp");
		await highlighted(opd);
		await key("ArrowDown");
		await highlighted(hub);
		for (const _ of "hub") {
			await p.browser.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "Backspace",
				windowsVirtualKeyCode: 8,
			});
		}
		await highlighted(shop);
		assert.deepEqual(await choices(), tree);
		await p.browser.escape();
		await closed();
		await pick("hub", hub);
		await at(hub);
		await sidebar(hub);
		await pick("SHO", shop);
		await at(cart);
		// A project of which no session was seen: its own start.
		await pick("docs", docs);
		await at(docs);
		await sidebar(docs);
		// A container keeps its own sessions apart from those of the projects in it.
		await pick("personal", personal);
		await at(personal);
		await sidebar(personal);
		await p.browser.wait(`document.querySelector('[data-coding-row="${plugins}"]') !== null`);

		await openList();
		await p.browser.call("Input.insertText", { text: "zzz" });
		await p.browser.wait(`document.querySelector('[data-vantuh-projects]').innerText.includes("Nothing found")`);
		assert.deepEqual(await choices(), []);
	});

it("goes to what is typed on the closed row", { skip: BROWSER_SKIP }, async () => {
	await open();
	await show(fix);
	await sidebar(plugins);
	await show(cart);
	await sidebar(shop);
	await openList();
	await p.browser.escape();
	await closed();
	await focused(TITLE);
	const type = (text: string) => p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: text, text });
	await type("a");
	await sidebar("all");
	// Letters typed together are one search.
	await new Promise((resolve) => setTimeout(resolve, 1000));
	await type("d");
	await sidebar(docs);
});

it("shows the whole tree under All projects until a project is picked", { skip: BROWSER_SKIP }, async () => {
	await open();
	await show(fix);
	await sidebar(plugins);
	await pick("all", "all");
	await sidebar("all");
	await at(fix);
	await show(cart);
	await sidebar("all");
	await p.browser.reload();
	await sidebar("all");
	await pick("shop", shop);
	await sidebar(shop);
	await at(cart);
});

it(
	"keeps the last project on a page of none, also after a reload, until it is gone",
	{ skip: BROWSER_SKIP },
	async () => {
		await open();
		await show(fix);
		await sidebar(plugins);
		await show(loose);
		await sidebar(plugins);
		await p.browser.reload();
		await sidebar(plugins);
		await things.setArchived({ workspace: plugins, parent: personal, archived: true }, context);
		await sidebar("all");
		await openList();
		await p.browser.wait(`document.querySelector('[data-vantuh-choice="${plugins}"]') === null`);
		await p.browser.escape();
		await show(cart);
		await sidebar(shop);
	},
);

it("opens the project's start once its last session was archived elsewhere", { skip: BROWSER_SKIP }, async () => {
	await open();
	await show(fix);
	await sidebar(plugins);
	await pick("shop", shop);
	await at(shop);
	await things.setArchived({ workspace: fix, parent: plugins, archived: true }, context);
	await p.browser.wait(`document.querySelector('[data-coding-row="${fix}"]') === null`);
	await pick("plug", plugins);
	await at(plugins);
	await sidebar(plugins);
	assert.doesNotMatch(await p.browser.text("body"), /Not available/);
});

it("shows the questions and failures in projects the sidebar doesn't show", { skip: BROWSER_SKIP }, async () => {
	await open();
	await show(fix);
	await sidebar(plugins);
	const ask = { input: { question: "Which currency?" }, why: "" };
	await agentAsks(p.server.host, sessionOf(cart), Question, ask, context);
	await p.browser.wait(`document.querySelector('${TITLE} [title="1 waiting for you in other projects"]') !== null`);
	await openList();
	await p.browser.wait(
		`document.querySelector('[data-vantuh-choice="${shop}"] [title="1 waiting for you"]') !== null`,
	);
	const failed = {
		row: cart,
		touchedAt: Date.now() as EpochMs,
		attention: "failed",
		summary: { run: "failed", busy: 0, answeredAt: 0 as EpochMs, main: "1" as ConversationKey },
	} as const;
	await setRowFacts(await p.server.host.get(Things, {}, context), SessionWorkspace, failed, context);
	await p.browser.wait(`document.querySelector('[data-vantuh-choice="${shop}"] [title="1 failed"]') !== null`);
	await p.browser.escape();
	await pick("work", work);
	await sidebar(work);
	await p.browser.wait(`document.querySelector('${TITLE} [title]') === null`);
});

it(
	"opens by its command: the sidebar's list, or the command menu where none shows",
	{ skip: BROWSER_SKIP },
	async () => {
		await open();
		await show(cart);
		await sidebar(shop);
		await command();
		await focused(FIELD);
		await p.browser.escape();
		await closed();

		/** The menu's own list, its field ready to type in. */
		const listed = async () => {
			await p.browser.wait(`document.querySelector('[role="option"]')?.innerText.includes("shop")`);
			await focused("[data-command-menu] input");
		};
		await p.browser.click("[data-coding-rail-collapse]");
		await p.browser.wait(`!document.querySelector('${TITLE}').checkVisibility()`);
		await command();
		await listed();
		await p.browser.escape();

		await p.open(`/at/w/${things.pi}?app=${ProjectsApp}`);
		await p.browser.settled("[data-vantuh-place]");
		await command();
		await listed();
		await p.browser.call("Input.insertText", { text: "docs" });
		await p.browser.wait(`document.querySelector('[role="option"][data-highlighted]')?.innerText.includes("docs")`);
		await p.browser.enter();
		await at(docs);
		await p.browser.click("[data-coding-rail-collapse]");
		await sidebar(docs);
	},
);

it("fits a phone, in the drawer and with it closed", { skip: BROWSER_SKIP }, async () => {
	await open(["projects"], { viewport: PHONE });
	await show(cart);
	await openDrawer(p.browser);
	await sidebar(shop);
	await p.browser.settled(TITLE);
	assert.ok((await p.browser.box(TITLE)).height >= 40);
	const [tile, name] = [
		await p.browser.box(`${TITLE} > :first-child`),
		await p.browser.box(`${TITLE} > :nth-child(2)`),
	];
	assert.ok(name.x - (tile.x + tile.width) < 16, "the name stands beside its tile");
	await openList();
	const { x, width } = await p.browser.box("[data-vantuh-projects]");
	assert.ok(x >= 0 && x + width <= PHONE.width);
	await p.browser.settled("[data-vantuh-projects]");
	assert.ok((await p.browser.box(`[data-vantuh-choice="${hub}"]`)).height >= 40);
	// Escape closes the list alone, not the drawer below it.
	await p.browser.escape();
	await closed();
	await openList();
	await p.browser.call("Input.insertText", { text: "docs" });
	await p.browser.click(`[data-vantuh-choice="${docs}"]`);
	await at(docs);
	await p.browser.wait(`!document.querySelector('${TITLE}').checkVisibility({ visibilityProperty: true })`);

	await command();
	await p.browser.wait(`document.querySelector('[role="option"]')?.innerText.includes("docs")`);
	assert.equal(await p.browser.evaluate(`document.querySelector('[data-vantuh-projects]')`), null);
});

it("shows the project before in a long list, a deep tree and at 320px", { skip: BROWSER_SKIP }, async () => {
	await open(["projects"], { viewport: { ...PHONE, width: 320, height: 568 } });
	let deep = hub;
	for (let level = 3; level < 9; level += 1) deep = await project(`level-${level}-with-a-name-that-never-ends`, deep);
	const within = await session("Deep", deep);
	for (let each = 0; each < 9; each += 1) await project(`a-${each}`, things.pi);
	await show(within);
	await sidebar(deep);
	await show(fix);
	await openDrawer(p.browser);
	await sidebar(plugins);
	await openList();
	await highlighted(deep);
	await inView(deep);
	await p.browser.call("Input.insertText", { text: "a" });
	await p.browser.call("Input.insertText", { text: "-8" });
	await p.browser.wait(`document.querySelector('[data-vantuh-choice][data-highlighted]')?.innerText.includes("a-8")`);
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", windowsVirtualKeyCode: 8 });
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", windowsVirtualKeyCode: 8 });
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", windowsVirtualKeyCode: 8 });
	await highlighted(deep);
	await inView(deep);
	// Names give way, the rows don't.
	assert.deepEqual(
		await p.browser.evaluate(
			`[...document.querySelectorAll('[data-vantuh-projects], [data-vantuh-projects] [role="listbox"], [data-vantuh-choice]')].filter((each) => {
				const { left, right } = each.getBoundingClientRect();
				return left < 0 || right > innerWidth || each.scrollWidth > each.clientWidth;
			}).length`,
		),
		0,
	);
	assert.ok(
		(await p.browser.evaluate<number>(
			`document.querySelector('[data-vantuh-choice="${deep}"] > span[title]').getBoundingClientRect().width`,
		)) > 80,
	);
	await p.browser.click(`[data-vantuh-choice="${deep}"]`);
	await at(within);
});

it("shows no title while there is no project", { skip: BROWSER_SKIP }, async () => {
	await open();
	for (const [workspace, parent] of [
		[personal, things.pi],
		[work, things.pi],
	] as const)
		await things.setArchived({ workspace, parent, archived: true }, context);
	await show(loose);
	await p.browser.settled(`[data-coding-row="${loose}"]`);
	await p.browser.wait(`document.querySelector('${TITLE}') === null`);
});
