// A card of the project's board goes to its Main (`../../kanban/takers.ts`): on a real server with both plugins, given by
// a person who presses, read and moved by Main with the board's own tools. The button in a browser runs only when asked:
// `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { after, afterEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type PluginName,
	type SessionId,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { type BoardId, BoardKind, type Task } from "../../kanban/contract.ts";
import { KanbanStore } from "../../kanban/store.ts";
import { repositoryOf } from "../../projects/test/repository.ts";
import { TeamStore } from "../store/store.ts";
import { NO_SESSION } from "../store/tables.ts";
import { World } from "./world.ts";

const both = await repositoryOf(["team", "kanban"], ["dictation", "projects", "panes-as-tabs"]);
const board = await repositoryOf(["kanban"], ["dictation"]);
const team = await repositoryOf(["team"], ["kanban", "projects", "panes-as-tabs"]);
after(() => Promise.all([both, board, team].map((repository) => repository.remove())));

type Person = Extract<PiRoamPrincipal, { kind: "person" }>;

let w: World;
let cards: BoardId;
let p: OpenedPage | undefined;
afterEach(async () => {
	await p?.close(context);
	p = undefined;
	await w?.close();
});

async function open(main: string[] = ["Noted."], given?: TestServer): Promise<void> {
	const server = given ?? (await testServer({ plugins: [both.root, TEST_MODEL_PROVIDER] }, context));
	w = new World();
	await w.open({ main }, {}, { server, as: await owner(server, context) });
	const by = { kind: "person", person: w.me.person } as const;
	const made = { workspace: w.project, name: "Board", input: {}, by };
	cards = (await w.root(async (ctx) => makeThing(await ctx.get(Things, {}), BoardKind, made, ctx))).thing;
}

const held = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(BoardKind.contract, { workspace: w.project, thing: cards });

/** A new card; its id. */
const card = async (title: string, description = ""): Promise<string> =>
	w.root(async (ctx) => (await (await held(ctx)).add!({ title, description }, ctx)).task);

/** Presses the card's button, for `as`; the session it answers. */
const press = async (task: string, as: Person = w.me): Promise<SessionId> =>
	w.server.host.root(async (ctx) => (await (await held(ctx)).takeIntoWork!({ task }, ctx)).session, context, {
		principal: as,
	});

const move = (task: string, column: Task["column"]) =>
	w.root(async (ctx) => (await held(ctx)).update!({ task, column }, ctx));

const stored = (task: string) =>
	w.root(async (ctx) => (await (await ctx.get(KanbanStore, {})).one({ board: cards, task }, ctx))!);

/** The sessions of the project by name. */
const sessions = () =>
	w.root(async (ctx) => {
		const children = await (await ctx.get(Workspace, { workspace: w.project })).children.watch(ctx);
		await children.stop();
		return children.value.rows.filter(({ kind }) => kind === SessionWorkspace.name).map(({ name }) => name);
	});

/** The project, to take sessions out of it. */
const place = async (ctx: Ctx<PiRoamPrincipal>) =>
	withTicks(await ctx.get(Workspace, { workspace: w.project }), "move")!;

const archive = (session: SessionId) =>
	w.root(async (ctx) =>
		(await place(ctx)).archiveWorkspace({ workspace: session as unknown as WorkspaceId, archived: true }, ctx),
	);

/** All that `session`'s main conversation holds, once `is` holds of it. */
async function read(session: SessionId, what: string, is: (text: string) => boolean): Promise<string> {
	let text = "";
	for (let tries = 0; tries < 300; tries++) {
		text = await w.root(async (ctx) => {
			const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
			return JSON.stringify((await feed.entries({ limit: 100, order: "ascending" }, ctx)).items);
		});
		if (is(text)) return text;
		await sleep(100);
	}
	throw new Error(`never: ${what}; there is ${text}`);
}

/** How often `text` tells of `task`. */
const told = (text: string, task: string) =>
	text.split("Please take this card from our kanban board").filter((part) => part.includes(`task ${task})`)).length;

const BOARD = "tools.vantuh__kanban__board__";

it("goes to Main in the person's name, who reads it and moves it to review; no session is made", async () => {
	await open([
		callAnswer("codemode", {
			code: `const [{ thing: board }] = await tools.pi__things__workspace__things({ kind: "vantuh__kanban__board" });
				const { task } = (await ${BOARD}list({ board })).tasks.find(({ column }) => column === "doing");
				const { markdown } = await ${BOARD}read({ board, task });
				await ${BOARD}update({ board, task, column: "review" });
				return "It asks: " + markdown;`,
		}),
		"Done, have a look.",
	]);
	const task = await card("Fix login", "500 on submit");
	const [first, second] = await Promise.all([press(task), press(task)]);
	assert.deepEqual([first, second], [w.main, w.main], "pressed twice at once");
	const text = await read(w.main, "answered", (said) => said.includes("Done, have a look."));
	assert.equal(told(text, task), 1, text);
	assert.match(text, /this card from our kanban board: \\"Fix login\\"/);
	assert.match(text, /It asks: 500 on submit/);
	assert.match(text, /With this session now \(each goes to `review` when it is finished\):\\n- Fix login \(board /);
	const { answers } = await w.root(async (ctx) =>
		(await ctx.get(SessionControl, { session: w.main })).answer({ entries: 1 }, ctx),
	);
	assert.deepEqual(answers[0]!.author, { kind: "person", person: w.me.person, name: w.me.name });
	const { column, session } = await stored(task);
	assert.deepEqual([column, session], ["review", w.main]);
	assert.deepEqual(await sessions(), ["Main"]);
	assert.equal(await press(task), w.main, "with Main already: only its session");
	assert.equal(told(await read(w.main, "read", () => true), task), 1);
});

it("waits while Main works, beside others, and can be given again from To do", async () => {
	await open([callAnswer("bash", { command: "sleep 3" }), "The first is done.", "Noted."]);
	const [one, two] = [await card("One"), await card("Two")];
	await press(one);
	await read(w.main, "at work on the first", (text) => text.includes("sleep 3"));
	assert.equal(await press(two), w.main);
	for (const task of [one, two]) {
		const { column, session } = await stored(task);
		assert.deepEqual([column, session], ["doing", w.main]);
	}
	const text = await read(w.main, "both answered", (said) => said.includes("Noted."));
	assert.ok(text.indexOf("The first is done.") < text.indexOf(`task ${two})`), "it interrupted nothing");

	await move(one, "todo");
	assert.equal(await press(one), w.main);
	assert.equal((await stored(one)).column, "doing");
	const again = await read(w.main, "told again", (said) => told(said, one) === 2);
	assert.equal(told(again, two), 1);
	assert.deepEqual(await sessions(), ["Main"]);
});

it("finds Main where it never was, was archived or was deleted", async () => {
	await open();
	const setMain = (main: SessionId) =>
		w.root(async (ctx) => (await ctx.get(TeamStore, {})).setMain({ team: w.team, main }, ctx));
	const mine = w.main;
	await setMain(NO_SESSION);
	const task = await card("Fix login");
	const opened = await press(task);
	assert.notEqual(opened, mine);
	assert.equal((await stored(task)).session, opened);

	await archive(opened);
	assert.equal(await press(task), opened, "back from the archive");
	const other = await card("Another");
	await archive(opened);
	assert.equal(await press(other), opened);
	await read(opened, "both told, once each", (text) => told(text, task) === 1 && told(text, other) === 1);

	await w.root(async (ctx) =>
		(await place(ctx)).removeWorkspace({ workspace: opened as unknown as WorkspaceId }, ctx),
	);
	for (let tries = 0; (await stored(task)).session !== ""; tries++) {
		assert.ok(tries < 100, "the link stays");
		await sleep(100);
	}
	const next = await press(task);
	assert.ok(next !== opened && next !== mine);
	await read(next, "the new one told", (text) => told(text, task) === 1);
});

it("is refused to who may not take cards, and to agents; one kept from Main gets a session", async () => {
	await open();
	const task = await card("Fix login");
	const viewer = await person(w.server, { name: "Viewer", in: [w.project], role: "viewer" }, context);
	await assert.rejects(press(task, viewer));
	await assert.rejects(
		w.server.host.root(async (ctx) => (await held(ctx)).takeIntoWork!({ task }, ctx), context, {
			principal: { kind: "worker", session: w.main },
		}),
	);
	assert.deepEqual([(await stored(task)).column, (await stored(task)).session], ["todo", ""]);

	const helper = await person(w.server, { name: "Helper", in: [w.project], role: "editor" }, context);
	const things = await thingsStore(w.server.host, context);
	for (const role of ["none", "viewer"] as const) {
		const party = { kind: "person", person: helper.person } as const;
		const by = { kind: "person", person: w.me.person } as const;
		const workspace = w.main as unknown as WorkspaceId;
		await things.setRole({ workspace, party, role, source: { kind: "manual" }, by }, context);
		const own = await card(`Kept out, ${role}`);
		assert.notEqual(await press(own, helper), w.main);
		// One that came back from Main, too.
		const back = await card(`Back, ${role}`);
		await press(back);
		await move(back, "todo");
		assert.notEqual(await press(back, helper), w.main);
	}
	const names = ["Back, none", "Back, viewer", "Kept out, none", "Kept out, viewer", "Main"];
	assert.deepEqual((await sessions()).sort(), names);
});

it("makes a session of its own where the team is off, and keeps it once it is on", async () => {
	const server = await testServer({ plugins: [board.root, TEST_MODEL_PROVIDER] }, context);
	// As an owner has it, to be switched off: a plugin under test can't be.
	await cp(team.root, join(server.userRoot, "team"), { recursive: true });
	await server.apply(context);
	const switchTeam = async (on: boolean) => {
		const { plugins } = (await server.host.registry(ServerRuntime, context)).value;
		const request = { plugins: ["vantuh.team" as PluginName], on };
		const answer = await plugins.change({ kind: "switch", request }, context);
		assert.equal(answer.kind, "delivered", JSON.stringify(answer));
	};
	await switchTeam(true);
	await open(["Noted."], server);
	const given = await card("Given");
	assert.equal(await press(given), w.main);
	await switchTeam(false);
	const plain = await card("Plain");
	const own = await press(plain);
	assert.notEqual(own, w.main);
	assert.deepEqual((await sessions()).sort(), ["Main", "Plain"]);
	assert.equal(await press(given), w.main, "a card given before keeps its session");
	await switchTeam(true);
	await move(plain, "todo");
	assert.equal(await press(plain), own);
	assert.equal(await press(await card("Next")), w.main);
});

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`has one button, to Main and then of Main, on a ${name}`, { skip: BROWSER_SKIP, timeout: 60_000 }, async () => {
		p = await openPage({ plugins: [both.root, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
		const { browser } = p;
		await open(["I'm on it."], p.server);
		const task = await card("Fix login", "The form answers 500 when the password has a space in it.");
		await card("Say on the front page what the site is for");
		const picture = async (what: string) => {
			const folder = process.env.TEAM_PICTURES;
			if (folder !== undefined) await browser.screenshot(`${folder}/card-${what}-${name}.png`);
		};
		const details = `[data-kanban-details="${task}"]`;
		const button = (text: string) =>
			`[...document.querySelectorAll('${details} button')].find((each) => each.textContent === "${text}")`;
		const shows = (text: string) => browser.wait(`${button(text)} !== undefined`);
		await p.open(`/at/w/${w.project}/t/${cards}`);
		await browser.settled(`[data-kanban-task="${task}"]`);
		await browser.click(`[data-kanban-task="${task}"]`);
		await shows("Give to Main");
		await picture("give");
		const others = `['Take into work', 'Open session', 'Open Main'].some((text) =>
			document.querySelector('${details}').textContent.includes(text))`;
		assert.equal(await browser.evaluate(others), false);
		await browser.evaluate(`${button("Give to Main")}.click()`);
		await shows("Open Main");
		assert.equal((await stored(task)).column, "doing");
		assert.match(await browser.text(`[data-kanban-task="${task}"]`), /With Main/);
		await picture("open");
		await browser.escape();
		await browser.wait(`document.querySelector('${details}') === null`);
		await picture("board");
		await browser.click(`[data-kanban-task="${task}"]`);

		await move(task, "todo");
		await shows("Give to Main");
		assert.doesNotMatch(await browser.text(`[data-kanban-task="${task}"]`), /Main|session/);
		await browser.evaluate(`${button("Give to Main")}.click()`);
		await shows("Open Main");

		// Archived, Main comes back on the press.
		await archive(w.main);
		await browser.evaluate(`${button("Open Main")}.click()`);
		await browser.wait(`location.pathname.includes("${w.main}")`);
		await browser.wait(`document.body.textContent.includes("I'm on it.")`);
		await picture("main");
	});
