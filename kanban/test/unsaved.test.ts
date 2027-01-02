// What is written on the board and not saved yet, in a browser: beside another writer, through a refusal, an apply, a
// reload, a way to another page and back, and the task's end.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	type PiRoamPrincipal,
	type Reference,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { type BoardId, BoardKind, DESCRIPTION_BYTES_MAX, type Task } from "../contract.ts";
import { KanbanStore } from "../store.ts";

const repository = await repositoryOf(["kanban"], ["dictation", "projects"]);
after(() => repository.remove());

let p: OpenedPage;
let project: WorkspaceId;
let board: BoardId;
afterEach(() => p?.close(context));

const root = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => p.server.host.root(fn, context);

/** Does something to the board that this page didn't: an agent's edit, another person's. */
const elsewhere = <T>(fn: (ref: Reference<typeof BoardKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	root(async (ctx) => fn(await ctx.get(BoardKind.contract, { workspace: project, thing: board }), ctx));

const stored = (task: string) =>
	root(async (ctx) => (await (await ctx.get(KanbanStore, {})).one({ board, task }, ctx)) as Task);

/** The board open in a browser, with one task; its id. */
async function open(plugins = repository.root, viewport: Viewport = DESKTOP): Promise<string> {
	p = await openPage({ plugins: [plugins], as: owner, viewport }, context);
	const by = { kind: "person", person: p.as.person } as const;
	await root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const input = { folder: p.server.home as FolderPath };
		project = (await makeWorkspace(things, Project, { workspace, name: "Site", input, by }, ctx)).workspace;
		board = (await makeThing(things, BoardKind, { workspace: project, name: "Board", input: {}, by }, ctx)).thing;
	});
	const { task } = await elsewhere((ref, ctx) => ref.add!({ title: "Fix login", description: "500 on submit" }, ctx));
	await p.open(`/at/w/${project}/t/${board}`);
	await p.browser.settled(card(task));
	return task;
}

const card = (task: string) => `[data-kanban-task="${task}"]`;
const TITLE = `[data-sheet-frame] [aria-label="Title"]`;
const TEXT = `[data-sheet-frame] textarea`;
const ERROR = `[data-sheet-frame] [data-error-line]`;

/** In the page: \`selector\`'s text becomes \`text\`, as typed. */
const typed = (selector: string, text: string) => `{
	const field = document.querySelector('${selector}');
	field.focus();
	Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(text)});
	field.dispatchEvent(new Event("input", { bubbles: true }));
}`;
const pressed = (selector: string, keys = "") =>
	`document.querySelector('${selector}').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ${keys} }));`;
const button = (text: string) =>
	`[...document.querySelectorAll("button")].find((each) => each.textContent === "${text}" || each.ariaLabel === "${text}")`;
const press = async (text: string) => {
	await p.browser.wait(`${button(text)} !== undefined`);
	await p.browser.evaluate(`${button(text)}.click()`);
};
const type = (selector: string, text: string) => p.browser.evaluate(typed(selector, text));
const value = (selector: string) => p.browser.evaluate<string>(`document.querySelector('${selector}')?.value`);
const says = (words: string) =>
	p.browser.wait(`document.querySelector('${ERROR}')?.textContent.includes(${JSON.stringify(words)})`);
/** Until \`is\` holds of the task as the server has it. */
async function until(task: string, is: (now: Task) => boolean): Promise<Task> {
	for (;;) {
		const now = await stored(task);
		if (is(now)) return now;
		await new Promise((done) => setTimeout(done, 50));
	}
}
const openTask = async (task: string) => {
	await p.browser.click(card(task));
	await p.browser.settled(TITLE);
};
const write = async (task: string, text: string) => {
	await openTask(task);
	await press("Edit");
	await p.browser.settled(TEXT);
	await type(TEXT, text);
};
const close = async () => {
	await p.browser.escape();
	await p.browser.wait(`document.querySelector('[data-sheet-frame]') === null`);
};
const unsaved = (task: string) =>
	p.browser.wait(`document.querySelector('${card(task)}')?.textContent.includes("Not saved")`);
const edit = (task: string, old: string, next: string) =>
	elsewhere((ref, ctx) => ref.edit!({ task, edits: [{ old, new: next }] }, ctx));

const CASE = { skip: BROWSER_SKIP, timeout: Number(process.env.CASE_MS ?? 120_000) };

describe("a description being written while an agent edits it", () => {
	it("replaces the agent's only once the person was told of that very one", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await edit(task, "500", "A 500");
		await press("Save");
		await says("changed meanwhile");
		assert.equal((await stored(task)).description, "A 500 on submit");
		assert.equal(await value(TEXT), "Mine");

		await edit(task, "A 500", "Always a 500");
		await press("Save");
		// Told again: the words went for the time of the save.
		await p.browser.wait(`${button("Save")}.disabled === false`);
		await says("changed meanwhile");
		assert.equal((await stored(task)).description, "Always a 500 on submit");

		await press("Save");
		await until(task, ({ description }) => description === "Mine");
		await p.browser.wait(`document.querySelector('${ERROR}') === null`);
		assert.deepEqual(p.browser.errors, []);
	});

	it("doesn't replace it after a refusal that said something else", CASE, async () => {
		const task = await open();
		await write(task, "é".repeat(DESCRIPTION_BYTES_MAX / 2 + 1));
		await edit(task, "500", "A 500");
		await press("Save");
		await says("64 KiB");
		await type(TEXT, "Mine");
		await press("Save");
		await says("changed meanwhile");
		assert.equal((await stored(task)).description, "A 500 on submit");
	});

	it("still tells of it once the task is opened again", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await edit(task, "500", "A 500");
		await press("Save");
		await says("changed meanwhile");
		await close();
		await unsaved(task);
		await openTask(task);
		await says("changed meanwhile");
	});
});

describe("a title being typed while somebody renames the task", () => {
	it("stays, and replaces the other's only once the person was told", CASE, async () => {
		const task = await open();
		await openTask(task);
		await type(TITLE, "Fix the login form");
		await elsewhere((ref, ctx) => ref.update!({ task, title: "Repair login" }, ctx));
		await p.browser.wait(`document.querySelector('${card(task)}').textContent.includes("Repair login")`);
		assert.equal(await value(TITLE), "Fix the login form");

		await p.browser.evaluate(`document.activeElement.blur()`);
		await says("Repair login");
		assert.equal((await stored(task)).title, "Repair login");
		// Closing is no yes to replacing it.
		await close();
		await unsaved(task);
		await openTask(task);
		await says("Repair login");
		assert.equal(await value(TITLE), "Fix the login form");
		await p.browser.evaluate(pressed(TITLE));
		await until(task, ({ title }) => title === "Fix the login form");
		await p.browser.wait(`!document.querySelector('${card(task)}').textContent.includes("Not saved")`);
	});

	it("goes with Use theirs alone, never with the description's Cancel", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await p.browser.evaluate(`document.querySelector('${TITLE}').focus()`);
		await type(TITLE, "Fix the login form");
		await elsewhere((ref, ctx) => ref.update!({ task, title: "Repair login" }, ctx));
		// The press leaves the title, whose save is refused after the description was thrown away.
		await p.browser.evaluate(`{ document.activeElement.blur(); ${button("Cancel")}.click(); }`);
		await says("Repair login");
		assert.equal(await value(TITLE), "Fix the login form");

		await press("Edit");
		await p.browser.settled(TEXT);
		await type(TEXT, "Mine");
		await press("Use theirs");
		await p.browser.wait(`document.querySelector('${TITLE}').value === "Repair login"`);
		assert.equal(await value(TEXT), "Mine");
	});

	it("is saved on closing the task when nobody did", CASE, async () => {
		const task = await open();
		await openTask(task);
		await type(TITLE, "Fix the login form");
		await close();
		await until(task, ({ title }) => title === "Fix the login form");
	});
});

describe("a save", () => {
	it("goes with Ctrl+Enter also while the task is being taken into work", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await p.browser.evaluate(`{ ${button("Take into work")}.click(); ${pressed(TEXT, "ctrlKey: true")} }`);
		await until(task, ({ description }) => description === "Mine");
	});

	it("takes along what was written since the one under way", CASE, async () => {
		const task = await open();
		await write(task, "One");
		await p.browser.evaluate(
			`{ ${pressed(TEXT, "ctrlKey: true")} ${typed(TEXT, "One, two")} ${pressed(TEXT, "ctrlKey: true")} }`,
		);
		await until(task, ({ description }) => description === "One, two");
		assert.deepEqual(p.browser.errors, []);
	});

	it("of an empty title says that a task needs one", CASE, async () => {
		const task = await open();
		await openTask(task);
		await type(TITLE, " ");
		await p.browser.evaluate(pressed(TITLE));
		await says("needs a title");
		await close();
		await openTask(task);
		assert.equal(await value(TITLE), "Fix login");
		await close();

		await press("New task");
		await p.browser.settled(TEXT);
		await type(TEXT, "Words");
		await p.browser.evaluate(pressed(TEXT, "ctrlKey: true"));
		await says("needs a title");
	});

	it("of a new task keeps what was typed while it was added", CASE, async () => {
		await open();
		await press("New task");
		await p.browser.settled(TITLE);
		await type(TITLE, "Search");
		await type(TEXT, "In titles");
		await p.browser.evaluate(`{ ${pressed(TEXT, "ctrlKey: true")} ${typed(TEXT, "In titles and texts")} }`);
		await p.browser.wait(`document.querySelector('[data-kanban-details]') !== null`);
		assert.equal(await value(TEXT), "In titles and texts");
		await press("Save");
		await p.browser.wait(`document.querySelector('${TEXT}') === null`);
	});
});

describe("what is written and not saved", () => {
	let edited: Awaited<ReturnType<typeof repositoryOf>> | undefined;
	afterEach(() => edited?.remove());
	const openEdited = async () => {
		edited = await repositoryOf(["kanban"], ["dictation", "projects"]);
		return open(edited.root);
	};
	/** Changes the plugin and applies it, until the page runs the new code. */
	const applied = async () => {
		const path = join(edited!.root, "kanban/messages.ts");
		await writeFile(path, (await readFile(path, "utf8")).replace('newTask: "New task"', 'newTask: "New card"'));
		await p.server.apply(context);
		await p.browser.wait(`${button("New card")} !== undefined`);
	};
	/** Writes in a task and in a new one, with a file. */
	const writeBoth = async (task: string) => {
		await write(task, "Mine");
		await close();
		await press("New task");
		await p.browser.settled(TITLE);
		await type(TITLE, "Search");
		await type(TEXT, "In titles");
		await p.browser.evaluate(`{
			const files = new DataTransfer();
			files.items.add(new File(["trace"], "log.txt", { type: "text/plain" }));
			const field = document.querySelector('[data-sheet-frame] input[type="file"]');
			field.files = files.files;
			field.dispatchEvent(new Event("change", { bubbles: true }));
		}`);
		await p.browser.wait(`document.querySelector('[data-sheet-frame]').textContent.includes("log.txt")`);
	};
	/** Both are there still; the file too, unless the page was loaded anew. */
	const findBoth = async (task: string, file: boolean, newTask = "New task") => {
		await unsaved(task);
		await openTask(task);
		assert.equal(await value(TEXT), "Mine");
		await close();
		await press(newTask);
		await p.browser.settled(TITLE);
		assert.deepEqual([await value(TITLE), await value(TEXT)], ["Search", "In titles"]);
		const sheet = await p.browser.text("[data-sheet-frame]");
		assert.equal(sheet.includes("log.txt"), file);
	};

	it("outlives an apply that comes in the middle of it", CASE, async () => {
		const task = await openEdited();
		await writeBoth(task);
		await applied();
		await findBoth(task, true, "New card");
		await press("Add");
		await p.browser.wait(`document.querySelector('[data-kanban-attachment]')?.textContent.includes("log.txt")`);
	});

	it("is a title too, when an apply takes its field away", CASE, async () => {
		const task = await openEdited();
		await openTask(task);
		await type(TITLE, "Fix the login form");
		await applied();
		await until(task, ({ title }) => title === "Fix the login form");
	});

	it("outlives a way to another page, and a reload but for the files", CASE, async () => {
		const task = await open();
		await writeBoth(task);
		await p.open("/");
		await p.browser.back();
		await p.browser.settled(card(task));
		await findBoth(task, false);
		await press("Add");
		await p.browser.wait(`document.querySelector('[data-kanban-details]') !== null`);
		await close();
		await press("New task");
		await p.browser.settled(TITLE);
		assert.deepEqual([await value(TITLE), await value(TEXT)], ["", ""]);
	});

	it("outlives leaving the board within Pi", CASE, async () => {
		const task = await open();
		await writeBoth(task);
		await close();
		await p.browser.evaluate(`document.querySelector('a[href*="${project}"]:not([href*="${board}"])').click()`);
		await p.browser.wait(`document.querySelector('[data-kanban-board]') === null`);
		await p.browser.back();
		await p.browser.settled(card(task));
		await findBoth(task, true);
	});

	it("is said to be there still when an agent deletes the task, until it is thrown away", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await elsewhere((ref, ctx) => ref.remove!({ task }, ctx));
		await p.browser.settled("[data-kanban-lost]");
		assert.match(await p.browser.text("[data-kanban-lost]"), /Fix login.*deleted/);
		await p.browser.reload();
		await p.browser.settled("[data-kanban-lost]");
		await press("Discard");
		await p.browser.wait(`document.querySelector('[data-kanban-lost]') === null`);
	});

	it("goes with Cancel, and with the task when the person deletes it", CASE, async () => {
		const task = await open();
		await write(task, "Mine");
		await press("Cancel");
		await p.browser.wait(`!document.querySelector('${card(task)}').textContent.includes("Not saved")`);
		await press("Edit");
		await p.browser.settled(TEXT);
		assert.equal(await value(TEXT), "500 on submit");
		await type(TEXT, "Mine");
		await press("Delete");
		await p.browser.wait(`document.querySelectorAll('[role="dialog"]').length > 1`);
		await p.browser.evaluate(
			`[...document.querySelectorAll('[role="dialog"] button')].filter((each) => each.textContent === "Delete").at(-1).click()`,
		);
		await p.browser.wait(`document.querySelector('${card(task)}') === null`);
		await p.browser.wait(`document.querySelector('[data-kanban-lost]') === null`);
	});
});

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`looks right on a ${name}`, { ...CASE, skip: BROWSER_SKIP || !process.env.KANBAN_PICTURES }, async () => {
		const picture = async (what: string) =>
			p.browser.screenshot(`${process.env.KANBAN_PICTURES}/unsaved-${what}-${name}.png`);
		const task = await open(repository.root, viewport);
		await write(task, "The form answers 500 when the password has a space in it.");
		await edit(task, "500", "A 500");
		await press("Save");
		await says("changed meanwhile");
		await type(TITLE, "Fix the login form");
		await elsewhere((ref, ctx) => ref.update!({ task, title: "Repair login" }, ctx));
		await p.browser.evaluate(`document.activeElement.blur()`);
		await says("Repair login");
		await picture("told");
		await close();
		await picture("card");
		await elsewhere((ref, ctx) => ref.remove!({ task }, ctx));
		await p.browser.settled("[data-kanban-lost]");
		await picture("deleted");
	});
