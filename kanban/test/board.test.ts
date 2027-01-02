// What a person does on the board while something else is still on its way, in a browser: drags, a new task, an upload
// that is refused; and where the focus is once a task is deleted.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { ATTACHMENT_BYTES_MAX, BoardKind } from "../contract.ts";

const repository = await repositoryOf(["kanban"], ["dictation"]);
after(() => repository.remove());

let p: OpenedPage;
let one: string;
let two: string;

if (!BROWSER_SKIP) {
	/** A board with the tasks One and Two in To do, open. */
	beforeEach(async () => {
		p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const made = { kind: Project.name, name: "Site", workspace: things.pi, input: { folder: p.server.home }, by };
		const project: WorkspaceId = await things.makeWorkspace(made, context);
		const board = await p.server.host.root(async (ctx) => {
			const place = { workspace: project, name: "Board", input: {}, by };
			const { thing } = await makeThing(await ctx.get(Things, {}), BoardKind, place, ctx);
			const held = await ctx.get(BoardKind.contract, { workspace: project, thing });
			one = (await held.add!({ title: "One" }, ctx)).task;
			two = (await held.add!({ title: "Two" }, ctx)).task;
			return thing;
		}, context);
		await p.open(`/at/w/${project}/t/${board}`);
		await p.browser.settled(card(two));
	});
	afterEach(() => p?.close(context));
}

const card = (task: string) => `[data-kanban-task="${task}"]`;
const TITLE = `[data-sheet-frame] [aria-label="Title"]`;
const ERROR = "[data-error-line]";
const button = (text: string) =>
	`[...document.querySelectorAll("button")].find((each) => each.textContent === "${text}")`;
const column = (name: string) =>
	p.browser.evaluate<string[]>(
		`[...document.querySelectorAll('[data-kanban-column="${name}"] [data-kanban-task]')].map((each) => each.textContent)`,
	);
const CASE = { skip: BROWSER_SKIP, timeout: 60_000 };

it("moves a card that is dropped while another is being saved", CASE, async () => {
	const drop = (task: string, to: string) => `{
		const dataTransfer = new DataTransfer();
		const told = (at, type) => at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
		const card = document.querySelector('${card(task)}');
		const column = document.querySelector('[data-kanban-column="${to}"]');
		told(card, "dragstart");
		await new Promise((drawn) => setTimeout(drawn));
		told(column, "dragover");
		told(column, "drop");
		told(card, "dragend");
	}`;
	await p.browser.evaluate(`(async () => { ${drop(one, "doing")} ${drop(two, "review")} })()`);
	await p.browser.wait(`document.querySelector('[data-kanban-column="doing"] ${card(one)}') !== null`);
	await p.browser.wait(`document.querySelector('[data-kanban-column="review"] ${card(two)}') !== null`);
});

it("keeps the task open that was opened while a new one was added", CASE, async () => {
	await p.browser.evaluate(`${button("New task")}.click()`);
	await p.browser.settled(TITLE);
	await p.browser.call("Input.insertText", { text: "Late" });
	await p.browser.evaluate(`{ ${button("Add")}.click(); document.querySelector('${card(two)}').click(); }`);
	await p.browser.wait(`document.querySelectorAll("[data-kanban-task]").length === 3`);
	await new Promise((resolve) => setTimeout(resolve, 300));
	assert.equal(await p.browser.evaluate(`document.querySelector("[data-kanban-details]")?.ariaLabel`), "Two");
});

it("says under its own task that a file wasn't attached, else names the task", CASE, async () => {
	await p.browser.click(card(one));
	await p.browser.settled(TITLE);
	await p.browser.evaluate(`{
		const files = new DataTransfer();
		files.items.add(new File([new Uint8Array(${ATTACHMENT_BYTES_MAX + 1})], "big.txt", { type: "text/plain" }));
		const field = document.querySelector('[data-sheet-frame] input[type="file"]');
		field.files = files.files;
		field.dispatchEvent(new Event("change", { bubbles: true }));
	}`);
	await p.browser.wait(
		`document.querySelector('[data-sheet-frame] ${ERROR}')?.textContent.includes("big.txt is too large")`,
	);
	assert.equal(await p.browser.evaluate(`document.querySelectorAll("${ERROR}").length`), 1);
	await p.browser.escape();
	await p.browser.wait(`document.querySelector("[data-sheet-frame]") === null`);
	assert.match(await p.browser.text(ERROR), /^“One”: big\.txt is too large/);
	await p.browser.click(card(two));
	await p.browser.settled(TITLE);
	assert.equal(await p.browser.evaluate(`document.querySelector("[data-sheet-frame] ${ERROR}")`), null);
});

for (const [name, viewport, first] of [
	["desktop", DESKTOP, "New task"],
	["phone", PHONE, "To do0"],
] as const)
	it(
		`has the focus on the card beside a deleted one, then on the board's first button, on a ${name}`,
		CASE,
		async () => {
			await p.browser.size(viewport);
			await p.browser.settled(card(one));
			/** All with the keyboard, as somebody does who needs the focus. */
			const remove = async (task: string) => {
				await p.browser.enter();
				await p.browser.settled(`[data-kanban-details="${task}"]`);
				await p.browser.evaluate(`${button("Delete")}.focus()`);
				await p.browser.enter();
				await p.browser.wait(`document.activeElement?.matches("[data-things-confirm-cancel]")`);
				await p.browser.evaluate(`document.querySelector("[data-things-confirm-go]").focus()`);
				await p.browser.enter();
				await p.browser.wait(`document.querySelector('${card(task)}') === null`);
				await p.browser.wait(`document.querySelector("[data-sheet-frame]") === null`);
				await new Promise((resolve) => setTimeout(resolve, 300));
			};
			await p.browser.evaluate(`document.querySelector('${card(one)}').focus()`);
			await remove(one);
			assert.ok(await p.browser.evaluate(`document.activeElement.matches('${card(two)}')`));
			await remove(two);
			assert.equal(await p.browser.evaluate("document.activeElement.textContent"), first);
			assert.deepEqual([await column("todo"), p.browser.errors], [[], []]);
		},
	);
