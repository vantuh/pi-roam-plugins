// The dashboard in a browser: a press on a session, on a project and on "+N more", what changes while it is open and what
// then stays under a hand, a project's Main (`../../team`), a quiet day, a phone, and Escape.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { after, afterEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type KindName,
	type PluginName,
	Question,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, ServerRuntime, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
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
import { type TaskId, type TeamId, TeamKind } from "../../team/contract.ts";
import { TeamStore } from "../../team/store/store.ts";
import { ProjectsApp } from "../plugin.ts";
import { repositoryOf } from "./repository.ts";

/** `team` imports from it, and without it doesn't start. */
const BESIDE = ["kanban", "memory", "panes-as-tabs"];

const repositories = new Map<string, Awaited<ReturnType<typeof repositoryOf>>>();
after(async () => {
	for (const repository of repositories.values()) await repository.remove();
});

let p: OpenedPage;
let things: TestThings;
/** Every project and session made, by name. */
const made = new Map<string, WorkspaceId>();
/** The team of each project that has one, by the project's name. */
const teams = new Map<string, TeamId>();
const id = (name: string) => made.get(name)!;
afterEach(() => p?.close(context));

type State = "rests" | "working" | "failed";

/** Shows a session's row as its plugin would, last touched `minutes` ago. */
async function facts(name: string, state: State, minutes = 0): Promise<void> {
	const all = await p.server.host.get(Things, {}, context);
	const summary = {
		run: state === "failed" ? "failed" : state === "working" ? "busy" : "idle",
		...(state === "failed" ? { reason: "no_model" } : {}),
		busy: state === "working" ? 1 : 0,
		answeredAt: 0 as EpochMs,
		main: "1" as ConversationKey,
	} as const;
	const touchedAt = (Date.now() - minutes * 60_000) as EpochMs;
	const attention = state === "rests" ? "none" : state;
	await setRowFacts(all, SessionWorkspace, { row: id(name), touchedAt, attention, summary }, context);
}

/** Leaves the sessions shown so far, until their workers are gone: each tells how its session is, over what `facts` says. */
async function rested(): Promise<void> {
	await dashboard();
	while (Object.keys(await p.server.workers(context)).length > 0) await new Promise((next) => setTimeout(next, 50));
}

const asks = (name: string) =>
	agentAsks(p.server.host, sessionOf(id(name)), Question, { input: { question: "Merge it?" }, why: "" }, context);

async function make(kind: KindName, name: string, parent: string | undefined): Promise<void> {
	const workspace = parent === undefined ? things.pi : id(parent);
	const input = kind === Project.name ? { folder: p.server.home } : {};
	const by = { kind: "person", person: p.as.person } as const;
	made.set(name, await things.makeWorkspace({ kind, name, workspace, input, by }, context));
}

/** personal > roam (six sessions) and trader (one), work > shop (one), and a session of no project; all at rest. */
async function open(
	on: readonly string[] = ["projects"],
	look: { readonly viewport?: Viewport; readonly colorScheme?: "light" | "dark" } = {},
): Promise<void> {
	const key = on.join();
	const repository = repositories.get(key) ?? (await repositoryOf(on, BESIDE));
	repositories.set(key, repository);
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP, ...look }, context);
	things = await thingsStore(p.server.host, context);
	for (const [name, parent] of [
		["personal", undefined],
		["roam", "personal"],
		["trader", "personal"],
		["work", undefined],
		["shop", "work"],
	] as const)
		await make(Project.name, name, parent);
	for (const [index, [name, parent]] of (
		[
			["One", "roam"],
			["Two", "roam"],
			["Three", "roam"],
			["Four", "roam"],
			["Five", "roam"],
			["Six", "roam"],
			["Night run", "trader"],
			["Cart", "shop"],
			["Loose end", undefined],
		] as const
	).entries()) {
		await make(SessionWorkspace.name, name, parent);
		await facts(name, "rests", index + 1);
	}
}

const dashboard = () => p.open(`/at/w/${things.pi}?app=${ProjectsApp}`);
const at = (name: string) => p.browser.wait(`location.pathname.endsWith("/${id(name)}")`);
const place = (name: string) => `[data-vantuh-place="${id(name)}"]`;
const row = (name: string) => `[data-vantuh-session="${id(name)}"]`;
const sidebar = (root: string) =>
	p.browser.wait(`document.querySelector("[data-vantuh-project]")?.dataset.vantuhProject === "${root}"`);

/** What the page shows: each card with its rows, then the quiet projects. */
const SHOWN = `(() => {
	const words = (each) => [...each.querySelectorAll('[role="img"]')].map((sign) => sign.ariaLabel)
		.concat(each.querySelector("span[title]:not([role])").textContent).join(" ");
	const cards = [...document.querySelectorAll("[data-vantuh-card]")];
	return [
		...cards.map((card) => [...card.querySelectorAll("a, button")].map((each) => each.matches("button") ? each.textContent : words(each)).join(" | ")),
		[...document.querySelectorAll("[data-vantuh-place]")].filter((each) => each.closest("[data-vantuh-card]") === null).map(words).join(", "),
	];
})()`;
async function shows(...wanted: string[]): Promise<void> {
	let shown: string[] = [];
	for (let tries = 0; tries < 80; tries++) {
		shown = await p.browser.evaluate<string[]>(SHOWN);
		if (JSON.stringify(shown) === JSON.stringify(wanted)) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.deepEqual(shown, wanted);
}
const summary = () =>
	p.browser.evaluate<string>(`document.querySelector("h1").parentElement.innerText.replaceAll(/\\s+/g, " ")`);

for (const on of [["projects"], ["projects", "team", "theme"]])
	it(`leads to sessions and projects with ${on.join(", ")} on`, { skip: BROWSER_SKIP }, async () => {
		await open(on);
		for (const [index, name] of ["One", "Two", "Three", "Four", "Five"].entries())
			await facts(name, "working", index);
		await facts("Night run", "failed", 9);
		await asks("Six");
		// Seen last in its project, so the project's own press leads back there.
		await p.open(`/at/w/${id("Cart")}?app=${CodingApp}`);
		await sidebar(id("shop"));
		await dashboard();
		await shows(
			"roam | 1 waiting for you Six | Working One | Working Two | Working Three | +2 more",
			"trader | Failed: No model available Night run",
			"shop",
		);
		assert.equal(await summary(), "Projects 1 waits for you 1 failed 5 working");

		await p.browser.click("[data-vantuh-card] button");
		await shows(
			"roam | 1 waiting for you Six | Working One | Working Two | Working Three | Working Four | Working Five | Show less",
			"trader | Failed: No model available Night run",
			"shop",
		);
		assert.equal(await p.browser.evaluate("document.activeElement.ariaExpanded"), "true");
		// The hand that pressed is still there: where something starts gets a sign, no card among the others.
		await facts("Loose end", "working");
		await shows(
			"roam | 1 waiting for you Six | Working One | Working Two | Working Three | Working Four | Working Five | Show less",
			"trader | Failed: No model available Night run",
			"shop, Working Global",
		);
		// So does a question in a row that is folded away.
		await p.browser.click("[data-vantuh-card] button");
		await asks("Five");
		await shows(
			"1 waiting for you roam | 1 waiting for you Six | Working One | Working Two | Working Three | +2 more",
			"trader | Failed: No model available Night run",
			"shop, Working Global",
		);

		await p.browser.click(row("Night run"));
		await at("Night run");
		await sidebar(id("trader"));
		await p.browser.back();
		await p.browser.settled(place("shop"));
		await p.browser.click(place("shop"));
		await at("Cart");
		await sidebar(id("shop"));
		// Archived since, it is not what the project opens.
		const parent = id("shop");
		await things.setArchived({ workspace: id("Cart"), parent, archived: true }, context);
		await dashboard();
		await p.browser.settled(place("shop"));
		await p.browser.click(place("shop"));
		await at("shop");
		// No session was seen in this one: its own start, and out of the whole tree.
		await p.browser.click("[data-vantuh-project]");
		await p.browser.click('[data-vantuh-choice="all"]');
		await sidebar("all");
		await dashboard();
		await p.browser.settled(place("roam"));
		await p.browser.click(place("roam"));
		await at("roam");
		await sidebar(id("roam"));
		assert.deepEqual(p.browser.errors, []);
	});

/** Gives project `name` a team, whose Main is then known as `<name>'s Main`. */
async function team(name: string): Promise<void> {
	const workspace = id(name);
	const by = { kind: "person", person: p.as.person } as const;
	const { session } = await p.server.host.root(
		async (ctx) => {
			const all = await ctx.get(Things, {});
			const { thing } = await makeThing(all, TeamKind, { workspace, name: "Team", input: {}, by }, ctx);
			teams.set(name, thing);
			return (await ctx.get(TeamKind.contract, { workspace, thing })).open!({}, ctx);
		},
		context,
		{ principal: p.as },
	);
	made.set(`${name}'s Main`, session);
}

/** Makes `session` the coordinator of a landed task of project `name`'s team. */
async function landed(name: string, session: string): Promise<void> {
	await p.server.host.root(async (ctx) => {
		const store = await ctx.get(TeamStore, {});
		const [task, texts] = ["landed-task" as TaskId, { title: session, prompt: "", call: "start", target: "main" }];
		const places = { folder: p.server.home, base: "", gitBranch: "team/none", worktree: `${p.server.home}/none` };
		const card = { board: "", card: "" };
		await store.addTask({ task, team: teams.get(name)!, project: id(name), ...texts, ...places, ...card }, ctx);
		// The engine may have given it up already, as there is no repository.
		const set = { state: "landed", session: sessionOf(id(session)), cleaned: 1 } as const;
		await store.patch({ task, from: ["starting", "failed"], set }, ctx);
	}, context);
}

const switchTeam = async (on: boolean) => {
	const { plugins } = (await p.server.host.registry(ServerRuntime, context)).value;
	const request = { plugins: ["vantuh.team" as PluginName], on };
	const answer = await plugins.change({ kind: "switch", request }, context);
	assert.equal(answer.kind, "delivered", JSON.stringify(answer));
};

/** Until the dashboard's link to project `name` has the address of `session`. */
const leads = (name: string, session: string) =>
	p.browser.wait(`document.querySelector('${place(name)}')?.pathname.endsWith("/${id(session)}")`);

it("opens a project's Main where it has a team", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	// As an owner has it, to be switched off: a plugin under test can't be.
	await open();
	const repository = await repositoryOf(["team"], ["kanban", "memory", "projects", "panes-as-tabs"]);
	repositories.set("team alone", repository);
	await cp(repository.root, join(p.server.userRoot, "team"), { recursive: true });
	await p.server.apply(context);
	await switchTeam(true);
	// One holds others, the other is among them; what is below the first has none.
	for (const name of ["personal", "trader"]) await team(name);
	for (const name of ["Night run", "One", "Cart"]) {
		await p.open(`/at/w/${id(name)}?app=${CodingApp}`);
		await p.browser.wait(`(localStorage.getItem(Object.keys(localStorage)
			.find((key) => key.includes("vantuh.projects.visited"))) ?? "").includes("${id(name)}")`);
	}
	const press = async (name: string, session: string, card: boolean) => {
		await dashboard();
		await leads(name, session);
		assert.equal(
			await p.browser.evaluate(`document.querySelector('${place(name)}').closest("[data-vantuh-card]") !== null`),
			card,
		);
		await p.browser.click(place(name));
		await at(session);
		await sidebar(id(name));
	};
	await press("trader", "trader's Main", false);
	await press("personal", "personal's Main", false);
	await press("roam", "One", false);
	await press("shop", "Cart", false);

	// The switcher leads back to where one was. Then the same from a card.
	await p.open(`/at/w/${id("Night run")}?app=${CodingApp}`);
	await sidebar(id("trader"));
	await p.open(`/at/w/${id("Cart")}?app=${CodingApp}`);
	await sidebar(id("shop"));
	await p.browser.click("[data-vantuh-project]");
	await p.browser.click(`[data-vantuh-choice="${id("trader")}"]`);
	await at("Night run");
	await rested();
	await facts("Night run", "working");
	await facts("One", "working");
	await press("trader", "trader's Main", true);
	await press("roam", "One", true);

	// Without the plugin, and with Main in the archive, as ever. The page is open all the while.
	await p.open(`/at/w/${id("Night run")}?app=${CodingApp}`);
	await sidebar(id("trader"));
	await dashboard();
	await leads("trader", "trader's Main");
	await switchTeam(false);
	await leads("trader", "Night run");
	await switchTeam(true);
	await leads("trader", "trader's Main");
	const main = { workspace: id("trader's Main"), parent: id("trader") };
	await things.setArchived({ ...main, archived: true }, context);
	await leads("trader", "Night run");
	await p.browser.click(place("trader"));
	await at("Night run");

	// The session of a finished task makes no card, as long as the plugin is on to say which it is.
	await rested();
	await facts("Night run", "failed");
	await landed("trader", "Night run");
	const card = (shown: boolean) =>
		p.browser.wait(`[...document.querySelectorAll('${place("trader")}')]
			.map((each) => each.closest("[data-vantuh-card]") !== null).join() === "${shown}"`);
	await dashboard();
	await card(false);
	await switchTeam(false);
	await card(true);
	await switchTeam(true);
	await card(false);
	assert.deepEqual(p.browser.errors, []);
});

it("follows what goes on, and moves nothing under a hand", { skip: BROWSER_SKIP }, async () => {
	await open();
	await dashboard();
	await shows("roam, trader, shop");
	assert.equal(await summary(), "Projects Nothing going on");
	assert.equal(await p.browser.evaluate(`document.querySelectorAll("h2").length`), 0);

	await facts("Two", "working");
	await shows("roam | Working Two", "trader, shop");
	await asks("Two");
	await asks("Cart");
	await asks("Loose end");
	await facts("Two", "working", 3);
	await facts("Cart", "rests", 4);
	await facts("Loose end", "rests", 5);
	await shows(
		"roam | 1 waiting for you Two",
		"shop | 1 waiting for you Cart",
		"Global | 1 waiting for you Loose end",
		"trader",
	);

	const before = await p.browser.box(place("shop"));
	const move = (x: number, y: number) => p.browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
	await move(before.x + 9, before.y + 9);
	await move(before.x + 12, before.y + 9);
	await facts("Two", "failed", 3);
	await facts("One", "working");
	await facts("Night run", "working");
	// The signs are live; what has no row yet has its sign at its project.
	await shows(
		"Working roam | Failed: No model available 1 waiting for you Two",
		"shop | 1 waiting for you Cart",
		"Global | 1 waiting for you Loose end",
		"Working trader",
	);
	assert.deepEqual(await p.browser.box(place("shop")), before);
	// Off the page, over the sidebar's side of it or the window's edge.
	await p.browser.evaluate(
		`document.querySelector("h1").closest("header").parentElement.parentElement.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }))`,
	);
	await shows(
		"roam | Failed: No model available 1 waiting for you Two | Working One",
		"shop | 1 waiting for you Cart",
		"Global | 1 waiting for you Loose end",
		"trader | Working Night run",
		"",
	);
});

it("fits a small phone, a finger and the keyboard, and Escape goes back", { skip: BROWSER_SKIP }, async () => {
	await open(["projects"], { viewport: { ...PHONE, width: 320 } });
	const long = "A session whose name is far too long for any phone to show it whole on one line";
	await make(Project.name, "a-project-with-a-name-that-never-ends", "personal");
	await make(SessionWorkspace.name, long, "a-project-with-a-name-that-never-ends");
	await facts(long, "working");
	await asks("Cart");
	await p.open(`/at/w/${id("One")}?app=${CodingApp}`);
	await dashboard();
	await p.browser.settled(place("a-project-with-a-name-that-never-ends"));
	assert.deepEqual(
		await p.browser.evaluate(
			`[...document.querySelectorAll("[data-vantuh-place], [data-vantuh-session]")].filter((each) => {
				const { left, right, height } = each.getBoundingClientRect();
				return left < 0 || right > innerWidth || height < 44;
			}).map((each) => each.textContent)`,
		),
		[],
	);
	assert.ok(await p.browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
	assert.equal(await p.browser.evaluate(`document.querySelector('${row(long)} span[title]:not([role])').title`), long);
	await p.browser.escape();
	await at("One");
});
