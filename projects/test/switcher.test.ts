// The sidebar's title and its list in a browser: the project the page is in at any depth, a pick that opens the session
// last seen there, All projects, the command, and the dashboard's cards that lead to a sidebar that fits.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type KindName,
	Question,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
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
import { repositoryOf } from "../../attention/test/repository.ts";
import { ProjectsApp } from "../plugin.ts";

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
let fix: WorkspaceId;
let cart: WorkspaceId;
let loose: WorkspaceId;
afterEach(() => p?.close(context));

const make = (kind: KindName, name: string, workspace: WorkspaceId, input: Record<string, string> = {}) =>
	things.makeWorkspace({ kind, name, workspace, input, by: { kind: "person", person: p.as.person } }, context);
const project = (name: string, workspace: WorkspaceId) =>
	make(Project.name, name, workspace, { folder: p.server.home });
const session = (name: string, workspace: WorkspaceId) => make(SessionWorkspace.name, name, workspace);

/** personal > pi-roam-plugins (Fix login), work > shop (Cart) and docs, and a session of no project. */
async function open(
	on: readonly string[] = ["projects"],
	look: { readonly viewport?: Viewport; readonly colorScheme?: "light" | "dark" } = {},
): Promise<void> {
	const key = on.join();
	const repository = repositories.get(key) ?? (await repositoryOf(on));
	repositories.set(key, repository);
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP, ...look }, context);
	things = await thingsStore(p.server.host, context);
	personal = await project("personal", things.pi);
	plugins = await project("pi-roam-plugins", personal);
	work = await project("work", things.pi);
	shop = await project("shop", work);
	docs = await project("docs", work);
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

for (const on of [["projects"], ["projects", "attention", "team", "theme"]])
	it(`goes to a project by a few letters with ${on.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(on);
		await show(fix);
		// The nearest project above the session, not the one that holds it.
		await sidebar(plugins);
		assert.equal(await p.browser.text(`${TITLE} span:nth-of-type(2)`), "pi-roam-plugins");
		await show(cart);
		await sidebar(shop);

		await openList();
		// The cursor is on the current one, and what stands above it shows.
		await highlighted(shop);
		assert.equal(
			await p.browser.evaluate(`document.querySelector('[data-vantuh-choice="all"]').parentElement.scrollTop`),
			0,
		);
		assert.deepEqual(await choices(), [
			"All projects",
			"SH shop work",
			"PR pi-roam-plugins personal",
			"DO docs work",
			"PE personal",
			"WO work",
		]);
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
		assert.deepEqual(await p.browser.evaluate("[...new Set(window.fading)]"), [6]);

		await openList();
		// The arrow goes on from the current one, so to the one before it.
		await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown" });
		await highlighted(plugins);
		await p.browser.enter();
		await at(fix);
		await sidebar(plugins);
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

it("counts the questions that wait in projects the sidebar doesn't show", { skip: BROWSER_SKIP }, async () => {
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
		await p.browser.settled("[data-vantuh-area-card]");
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
	await p.browser.click("[data-coding-rail-open]");
	await sidebar(shop);
	await p.browser.settled(TITLE);
	assert.ok((await p.browser.box(TITLE)).height >= 40);
	await openList();
	const { x, width } = await p.browser.box("[data-vantuh-projects]");
	assert.ok(x >= 0 && x + width <= PHONE.width);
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

it(
	"leads from a dashboard card to the last session there, and past an archived one",
	{ skip: BROWSER_SKIP },
	async () => {
		await open();
		await show(cart);
		await sidebar(shop);
		await session("Newer", docs);
		// Being in a project without looking at a session there makes none of its sessions the last.
		const first = await session("First", docs);
		await show(first);
		await sidebar(docs);
		await show(cart);
		await sidebar(shop);
		await show(docs);
		await sidebar(docs);
		const card = `[data-vantuh-area-card="${work}"]`;
		await p.open(`/at/w/${things.pi}?app=${ProjectsApp}`);
		await p.browser.settled(card);
		await p.browser.click(card);
		await at(cart);
		await sidebar(shop);

		await things.setArchived({ workspace: cart, parent: shop, archived: true }, context);
		await p.open(`/at/w/${things.pi}?app=${ProjectsApp}`);
		await p.browser.settled(card);
		await p.browser.click(card);
		await sidebar(docs);
		assert.doesNotMatch(await p.browser.text("body"), /Not available/);
	},
);
