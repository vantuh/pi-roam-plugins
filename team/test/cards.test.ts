// A card of the project's board goes to its Main (`../../kanban/takers.ts`): on a real server with both plugins, given by
// a person who presses, read and moved by Main with the board's own tools. Then the card follows the tasks started for it.
// What a browser shows of both runs only when asked:
// `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	ChordError,
	type Context,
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
import { takeIntoWork } from "../../kanban/dispatch.ts";
import { KanbanStore } from "../../kanban/store.ts";
import { CardTakers } from "../../kanban/takers.ts";
import { attachFile } from "../../kanban/transfer.ts";
import { repositoryOf } from "../../projects/test/repository.ts";
import { FINAL_STATES } from "../contract.ts";
import { TeamStore } from "../store/store.ts";
import { NO_SESSION, type TaskRow } from "../store/tables.ts";
import { commit, World } from "./world.ts";

const both = await repositoryOf(["team", "kanban", "theme"], ["dictation", "memory", "projects", "panes-as-tabs"]);
const board = await repositoryOf(["kanban"], ["dictation", "projects"]);
const team = await repositoryOf(["team"], ["kanban", "memory", "projects", "panes-as-tabs"]);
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

async function open(main: string[] = ["Noted."], given?: TestServer, coordinator?: string[]): Promise<void> {
	const server = given ?? (await testServer({ plugins: [both.root, TEST_MODEL_PROVIDER] }, context));
	w = new World();
	await w.open({ main, ...(coordinator && { coordinator }) }, {}, { server, as: await owner(server, context) });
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
	assert.match(text, /With this session now \(each belongs in `review` once it is finished\):\\n- Fix login \(board /);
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

it("is with Main once, on one press, when Main's worker leaves as it is told", async () => {
	await open();
	const task = await card("Fix login");
	const { host } = w.server;
	let sent = 0;
	// Only the message is sent without naming whom it acts for. The first one is placed, and its answer lost with the link.
	const leaving = {
		root: async <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>, ctx: Context, as?: { principal: Person }) => {
			const answer = await host.root(fn, ctx, as);
			if (as === undefined && ++sent === 1)
				throw new ChordError({ code: "unavailable", message: "the link closed" });
			return answer;
		},
	};
	const runtime = { value: { host: leaving } as unknown as ServerRuntime };
	const takers = await host.registry(CardTakers, context);
	const { session } = await w.root(async (ctx) => {
		const parts = { runtime, takers, store: await ctx.get(KanbanStore, {}) };
		return host.root((mine) => takeIntoWork(parts, cards, task, mine), ctx, { principal: w.me });
	});
	assert.deepEqual([session, sent], [w.main, 2]);
	assert.equal((await stored(task)).column, "doing");
	assert.equal(told(await read(w.main, "answered", (text) => text.includes("Noted.")), task), 1);
});

async function switchTeam(server: TestServer, on: boolean): Promise<void> {
	const { plugins } = (await server.host.registry(ServerRuntime, context)).value;
	const request = { plugins: ["vantuh.team" as PluginName], on };
	const answer = await plugins.change({ kind: "switch", request }, context);
	assert.equal(answer.kind, "delivered", JSON.stringify(answer));
}

it("makes a session of its own where the team is off, and keeps it once it is on", async () => {
	const server = await testServer({ plugins: [board.root, TEST_MODEL_PROVIDER] }, context);
	// As an owner has it, to be switched off: a plugin under test can't be.
	await cp(team.root, join(server.userRoot, "team"), { recursive: true });
	await server.apply(context);
	await switchTeam(server, true);
	await open(["Noted."], server);
	const given = await card("Given");
	assert.equal(await press(given), w.main);
	await switchTeam(server, false);
	const plain = await card("Plain");
	const own = await press(plain);
	assert.notEqual(own, w.main);
	assert.deepEqual((await sessions()).sort(), ["Main", "Plain"]);
	assert.equal(await press(given), w.main, "a card given before keeps its session");
	await switchTeam(server, true);
	await move(plain, "todo");
	assert.equal(await press(plain), own);
	assert.equal(await press(await card("Next")), w.main);
});

/** The card's tasks have all moved it as far as they will, and it is in `column`. */
async function stands(task: string, column: Task["column"]): Promise<void> {
	const isBehind = ({ card, state, followed }: TaskRow) =>
		card === task && followed < (FINAL_STATES.includes(state) ? 2 : 1);
	for (let tries = 0; (await w.tasks()).some(isBehind); tries++) {
		assert.ok(tries < 100, "a task never moved its card");
		await sleep(100);
	}
	assert.equal((await stored(task)).column, column);
}

it("is named by Main in the task it starts, whose coordinator shows on it what it changed", async () => {
	const board = `const [{ thing: board }] = await tools.pi__things__workspace__things({ kind: "vantuh__kanban__board" });
		const [{ task }] = (await ${BOARD}list({ board })).tasks;`;
	const start =
		"return await tools.vantuh__team__team__start({ title: 'Fix it', prompt: 'Fix it.', card: { board, task } });";
	await open([callAnswer("codemode", { code: `${board} ${start}` }), "Started."], undefined, [
		callAnswer("bash", { command: "echo '# After' > after.md" }),
		callAnswer("codemode", { code: `${board} return await ${BOARD}attach({ board, task, path: "after.md" });` }),
		callAnswer("vantuh__team__team__conclude", { note: "Look at the card." }),
	]);
	const task = await card("Fix login");
	await press(task);
	await w.task("concluded", ({ state }) => state === "closed");
	await stands(task, "doing");
	const files = await w.root(
		async (ctx) => (await (await ctx.get(KanbanStore, {})).attachments.ofBoard.page({ board: cards }, 9, ctx)).items,
	);
	assert.deepEqual(
		files.map(({ task, name, byAgent }) => [task, name, byAgent]),
		[[task, "after.md", true]],
	);
});

describe("a card that tasks are for", () => {
	const of = (task: string) => ({ board: cards as string, task });
	const close = (row: { readonly task: string }) => w.asMe((ref, ctx) => ref.close!({ task: row.task as never }, ctx));

	it("is in progress while they are, and goes to review once all are over and one landed", async () => {
		await open();
		const task = await card("Fix login");
		const one = await w.started("One", undefined, of(task));
		await stands(task, "doing");
		assert.equal((await stored(task)).session, w.main, "with Main from then on");
		const brief = await read(one.session, "briefed", (text) => text.includes("Do: One"));
		assert.match(brief, new RegExp(`for a card of the project's kanban board \\(board ${cards}, task ${task}\\)`));
		assert.match(brief, /attach a picture of it to the card before you submit/);

		const two = await w.started("Two", undefined, of(task));
		await w.land(one);
		await stands(task, "doing");
		await close(two);
		await stands(task, "review");

		// New work for it brings it back; ended without a landing, it leaves Main nothing to decide, as One landed.
		const three = await w.started("Three", undefined, of(task));
		await stands(task, "doing");
		await close(three);
		await stands(task, "review");
	});

	it("stays where a person put it since, never leaves Done, and stays when nothing landed", async () => {
		await open();
		const [back, done, none] = [await card("Back"), await card("Done"), await card("None")];
		const [one, two, three] = [
			await w.started("One", undefined, of(back)),
			await w.started("Two", undefined, of(done)),
			await w.started("Three", undefined, of(none)),
		];
		for (const task of [back, done, none]) await stands(task, "doing");
		await move(back, "todo");
		await move(done, "done");
		await w.land(one);
		await w.land(two);
		await close(three);
		await stands(back, "todo");
		await stands(done, "done");
		await stands(none, "doing");
		const four = await w.started("Four", undefined, of(done));
		await stands(done, "done");
		await close(four);
	});

	it("is followed over a restart, once", async () => {
		await open();
		const task = await card("Fix login");
		const row = await w.started("One", undefined, of(task));
		await stands(task, "doing");
		commit(row.worktree, "one.md", "one\n");
		await w.submit(row.session);
		await w.task("asked about", ({ state }) => state === "asking");
		w.server = await w.server.restart(context);
		await stands(task, "doing");
		await w.answer(true);
		await w.task("landed", ({ state }) => state === "landed");
		await stands(task, "review");
		await move(task, "doing");
		w.server = await w.server.restart(context);
		await stands(task, "doing");
	});

	it("needs one on the project's own board", async () => {
		await open();
		const task = await card("Fix login");
		const elsewhere = await w.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: w.me.person } as const;
			const made = { workspace: await things.pi({}, ctx), name: "Else", input: {}, by };
			const { thing } = await makeThing(things, BoardKind, made, ctx);
			const ref = await ctx.get(BoardKind.contract, { workspace: made.workspace, thing });
			return { board: thing as string, task: (await ref.add!({ title: "Not here" }, ctx)).task };
		});
		await assert.rejects(w.started("A", undefined, of("0190a0a0")), /no task 0190a0a0 on the project's board/);
		await assert.rejects(w.started("B", undefined, elsewhere), /this project has no board/);
		await assert.rejects(w.started("C", undefined, { board: "nothing", task }), /this project has no board nothing/);
		assert.equal((await w.tasks()).length, 0);
	});

	it("stays where it was put while the team was off", async () => {
		const server = await testServer({ plugins: [board.root, TEST_MODEL_PROVIDER] }, context);
		await cp(team.root, join(server.userRoot, "team"), { recursive: true });
		await server.apply(context);
		await switchTeam(server, true);
		await open(["Noted."], server);
		const [left, moved] = [await card("Left"), await card("Moved")];
		await w.started("One", undefined, of(left));
		await w.started("Two", undefined, of(moved));
		await stands(left, "doing");
		await stands(moved, "doing");
		await switchTeam(server, false);
		await move(moved, "todo");
		await move(left, "review");
		await switchTeam(server, true);
		await stands(moved, "todo");
		await stands(left, "review");
	});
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

for (const [name, viewport, colorScheme] of [
	["desktop-light", DESKTOP, "light"],
	["desktop-dark", DESKTOP, "dark"],
	["phone-light", PHONE, "light"],
	["phone-dark", PHONE, "dark"],
] as const)
	it(`shows how its tasks stand, and pictures, on a ${name}`, { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
		p = await openPage({ plugins: [both.root, TEST_MODEL_PROVIDER], as: owner, viewport, colorScheme }, context);
		const { browser } = p;
		await open(["Noted."], p.server);
		const picture = async (what: string) => {
			const folder = process.env.TEAM_PICTURES;
			if (folder !== undefined) await browser.screenshot(`${folder}/work-${what}-${name}.png`);
		};
		const login = await card("Fix login when the password has a space in it", "The form answers 500.");
		const [front, search, given] = [await card("Say what the site is for"), await card("Search"), await card("Ask")];
		const of = (task: string) => ({ board: cards as string, task });
		const spaces = await w.started("Keep spaces in passwords", undefined, of(login));
		const words = await w.started("Say why a login failed", undefined, of(login));
		const said = await w.started("Say what the site is for", undefined, of(front));
		const found = await w.started("Search in titles", undefined, of(search));
		await press(given);
		await w.land(said);
		await stands(front, "review");
		await w.root(async (ctx) =>
			(await ctx.get(TeamStore, {})).patch(
				{ task: found.task, from: ["working"], set: { stopped: "it ended its turn without submitting" } },
				ctx,
			),
		);

		const sign = (task: string) => `[data-kanban-task="${task}"] [data-kanban-sign]`;
		const signed = (task: string, text: string) =>
			browser.wait(`document.querySelector('${sign(task)}')?.textContent === "${text}"`);
		await p.open(`/at/w/${w.project}/t/${cards}`);
		await signed(login, "working");
		await signed(front, "landed");
		await signed(search, "stopped");
		assert.match(await browser.text(`[data-kanban-task="${given}"]`), /With Main/);

		// Live: a question, its answer, the landing.
		commit(spaces.worktree, "spaces.md", "kept\n");
		await w.submit(spaces.session);
		await signed(login, "1");
		if (viewport === PHONE) {
			await browser.click('[data-kanban-tab="doing"]');
			await browser.settled(sign(login));
		}
		await picture("board");
		await browser.click(`[data-kanban-task="${login}"]`);
		const line = (row: TaskRow) => `[data-kanban-work="${row.task}"]`;
		await browser.settled(line(spaces));
		assert.match(await browser.text(line(spaces)), /Keep spaces in passwords1$/);
		assert.match(await browser.text(line(words)), /working$/);

		// What an agent attached: the pictures large on a press, and nothing in a file runs here.
		const harm =
			"<svg xmlns='http://www.w3.org/2000/svg' width='90' height='60' onload='top.harmed=1'>" +
			"<script>top.harmed = 1</script><rect width='90' height='60' fill='teal'/></svg>";
		const shot = await readFile(new URL("../../docs/board.png", import.meta.url));
		await w.server.host.root(
			async (ctx) => {
				const ref = await ctx.get(BoardKind.contract, {
					workspace: words.session as unknown as WorkspaceId,
					thing: cards,
				});
				const board = { attach: ref.attach!, append: ref.append!, detach: ref.detach! };
				for (const file of [
					new File([shot], "after.png", { type: "image/png" }),
					new File([harm], "drawing.svg", { type: "image/svg+xml" }),
					new File([`<script>top.harmed = 1</script>`], "report.html", { type: "text/html" }),
				])
					await attachFile(board, login, file, ctx);
			},
			context,
			{ principal: { kind: "worker", session: words.session } },
		);
		const thumbnails = "[data-kanban-attachment] button img";
		await browser.wait(`document.querySelectorAll('${thumbnails}').length === 2`);
		await browser.settled(thumbnails);
		assert.match(await browser.text("[data-kanban-attachment]"), /after\.png.+ · by an agent/);
		await browser.evaluate(`document.querySelector('[data-kanban-attachment]').scrollIntoView({ block: "center" })`);
		await picture("open");
		await browser.click(thumbnails);
		// Grown to its place.
		await browser.wait(`[...document.images].some((image) => image.getBoundingClientRect().width > 300)`);
		await sleep(500);
		await picture("large");
		assert.equal(await browser.evaluate("window.harmed"), undefined);
		await browser.escape();

		await w.answer(true);
		await browser.wait(`document.querySelector('${line(spaces)}').textContent.endsWith("landed")`);
		await signed(login, "working");
		await browser.click(`${line(words)} a`);
		await browser.wait(`location.pathname.includes("${words.session}")`);
	});
