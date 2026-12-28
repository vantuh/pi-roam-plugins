// The chat follows its end after a wheel move that wasn't meant to leave it, and stays put after one that was.
// The last case is Pi Roam without this plugin: once it fails, Pi Roam has fixed the bug and the plugin can go.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIELD = "[data-composer-field] [data-message]";
const LIST = `document.querySelector("[data-transcript-scroller]")`;
const GAP = `(${LIST}.scrollHeight - ${LIST}.clientHeight - ${LIST}.scrollTop)`;
const WIDE = `[...${LIST}.querySelectorAll("*")].find((each) => each.scrollWidth > each.clientWidth + 100 && /auto|scroll/.test(getComputedStyle(each).overflowX))`;

const lines = (count: number) => Array.from({ length: count }, (_, at) => `Line ${at} of the answer.`).join("\n\n");
const FIRST = `${lines(30)}\n\n\`\`\`ts\n${`const wide = "${"x".repeat(400)}";\n`.repeat(5)}\`\`\``;

let p: OpenedPage;
afterEach(() => p?.close(context));

/** A session with one long answer on the page, a wide code block at its end. */
async function open(plugins: readonly string[]): Promise<void> {
	p = await openPage({ plugins: [...plugins, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script: [FIRST, lines(20)] },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: { model }, by },
		context,
	);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await ask(1);
	assert.ok((await p.browser.evaluate<number>(GAP)) < 1, "it starts at its end");
}

/**
 * Sends a message and waits until `answers` answers are there and the list is at rest. With no click: a mouse button
 * let go anywhere on the page makes a list within 4 px of its end follow again.
 */
async function ask(answers: number): Promise<void> {
	await p.browser.settled(FIELD);
	await p.browser.evaluate(`document.querySelector("${FIELD}").focus({ preventScroll: true })`);
	await p.browser.call("Input.insertText", { text: "Go on" });
	await p.browser.enter();
	await p.browser.wait(`document.querySelectorAll("[data-transcript-answer-foot]").length === ${answers}`);
	await rest();
}

const rest = () => new Promise((resolve) => setTimeout(resolve, 700));

/** Turns the wheel over the middle of `element` (an expression), then lets it rest. */
async function wheel(element: string, turns: readonly (readonly [x: number, y: number])[]): Promise<void> {
	const at = await p.browser.evaluate<{ x: number; y: number }>(
		`(() => { const box = ${element}.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`,
	);
	for (const [deltaX, deltaY] of turns)
		await p.browser.call("Input.dispatchMouseEvent", { type: "mouseWheel", ...at, deltaX, deltaY });
	await rest();
}

for (const pixels of [1, 3])
	it(`follows after a slip of ${pixels} px`, { skip: BROWSER_SKIP }, async () => {
		await open([ROOT]);
		await wheel(LIST, [[0, -pixels]]);
		assert.equal(Math.round(await p.browser.evaluate<number>(GAP)), pixels, "the slip scrolled it");
		await ask(2);
		assert.ok((await p.browser.evaluate<number>(GAP)) < 1);
		assert.deepEqual(p.browser.errors, []);
	});

it("follows after a wide block is scrolled sideways with a drift up", { skip: BROWSER_SKIP }, async () => {
	await open([ROOT]);
	await wheel(WIDE, [
		[60, -5],
		[60, -5],
	]);
	assert.ok((await p.browser.evaluate<number>(`${WIDE}.scrollLeft`)) > 0, "the block scrolled");
	await ask(2);
	assert.ok((await p.browser.evaluate<number>(GAP)) < 1);
});

it("follows after a box in the chat is scrolled up to its start", { skip: BROWSER_SKIP }, async () => {
	await open([ROOT]);
	await p.browser.evaluate(`(() => {
		const box = document.createElement("div");
		box.id = "box";
		box.style.cssText = "height: 100px; overflow-y: auto";
		box.append(document.createElement("div"));
		box.firstElementChild.style.cssText = "height: 400px";
		${LIST}.firstElementChild.append(box);
		box.scrollTop = 30;
	})()`);
	await rest();
	assert.equal(await p.browser.evaluate("document.getElementById('box').scrollTop"), 30);
	await wheel("document.getElementById('box')", [
		[0, -20],
		[0, -20],
	]);
	assert.equal(await p.browser.evaluate("document.getElementById('box').scrollTop"), 0);
	await ask(2);
	assert.ok((await p.browser.evaluate<number>(GAP)) < 1);
});

it("stays where the reader scrolled up to", { skip: BROWSER_SKIP }, async () => {
	await open([ROOT]);
	await wheel(LIST, [[0, -100]]);
	await ask(2);
	assert.ok((await p.browser.evaluate<number>(GAP)) > 200);
});

it("Pi Roam alone still loses its end to a slip of 1 px", { skip: BROWSER_SKIP }, async () => {
	await open([]);
	await wheel(LIST, [[0, -1]]);
	await ask(2);
	assert.ok(
		(await p.browser.evaluate<number>(GAP)) > 200,
		"Pi Roam follows its end by itself now: check the README's cases without this plugin, then delete it",
	);
});
