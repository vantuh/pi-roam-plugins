// The popover of Pi Roam's context figure with this plugin's rows in it, in a browser: they stand in Pi's own page and
// come from Session Info's own object, so it takes the whole of both. A run asks the session's worker for nothing.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const FIELD = "[data-composer-field] [data-message]";
const FIGURE = '[data-figure="context"]';
const POPOVER = '[data-figure-detail="context"][data-open]';
const ROWS = "[data-vantuh-context]";
const STEP = callAnswer("codemode", { code: `return "x".repeat(24000);` });

/**
 * Counts the page's calls of Session Info's object in `window.asked`, off Chord's frames: the kind in the first byte's
 * low bits (1 a hold: its id, its contract; 3 a call: its id, its hold's id), numbers in LEB128. With `window.lose` the
 * next call never arrives and its connection ends, as when a phone wakes with a dead one.
 */
const COUNT_ASKS = `(() => {
	const send = WebSocket.prototype.send;
	const holds = new Set();
	window.asked = 0;
	WebSocket.prototype.send = function (data) {
		const bytes = new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength);
		let at = 1;
		const number = () => {
			let value = 0;
			for (let scale = 1; ; scale *= 128) {
				const byte = bytes[at++];
				value += (byte & 127) * scale;
				if (!(byte >= 128)) return value;
			}
		};
		const id = number();
		if ((bytes[0] & 31) === 1 && new TextDecoder().decode(bytes).includes("pi.debug.session-debug")) holds.add(id);
		if ((bytes[0] & 31) === 3 && holds.has(number())) {
			window.asked++;
			if (window.lose) {
				window.lose = false;
				setTimeout(() => this.close(), 100);
				return;
			}
		}
		send.call(this, data);
	};
})()`;

let repository: Awaited<ReturnType<typeof repositoryOf>> | undefined;
let p: OpenedPage;
afterEach(async () => {
	await p?.close(context);
	await repository?.remove();
});

const text = (selector: string) => p.browser.text(selector);
const asked = () => p.browser.evaluate<number>("window.asked");
const shown = (selector: string) =>
	p.browser.evaluate<boolean>(`document.querySelector(${JSON.stringify(selector)}) !== null`);
const gone = (selector: string) => p.browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`);

/** The texts the page has at `selector`, in order. */
const texts = (selector: string) =>
	p.browser.evaluate<string[]>(
		`[...document.querySelectorAll(${JSON.stringify(selector)})].map((found) => found.textContent)`,
	);

/** Sends `words`, and waits until `answers` answers are there. */
async function say(words: string, answers: number): Promise<void> {
	await p.browser.settled(FIELD);
	await p.browser.evaluate(`document.querySelector("${FIELD}").focus()`);
	await p.browser.call("Input.insertText", { text: words });
	await p.browser.enter();
	await p.browser.wait(`document.querySelectorAll("[data-transcript-answer-foot]").length === ${answers}`);
}

/** Opens a session of a scripted model with `plugins`, by default this one; `leaveOut`: Pi's plugins it is without. */
async function openSession(
	script: Parameters<typeof testModelProvider>[1]["script"],
	{ plugins = ["context"], leaveOut = [] as string[] } = {},
) {
	// Pi Roam has a plugin folder named `context` too, so not from this one.
	repository = await repositoryOf(plugins, ["projects"]);
	p = await openPage(
		{ plugins: [repository.root, TEST_MODEL_PROVIDER], leaveOut, as: owner, viewport: DESKTOP },
		context,
	);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Steps", workspace: things.pi, input: { model }, by },
		context,
	);
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: COUNT_ASKS });
	await p.open(`/at/w/${session}?app=${CodingApp}`);
}

it("adds to Pi's popover what Session Info counts, asked only while it is open", { skip: BROWSER_SKIP }, async () => {
	await openSession(["Hello.", STEP, STEP, STEP, "Done.", "A summary.", "Back again."]);
	await say("Go on", 1);
	await say("And now?", 2);
	assert.equal(await asked(), 0);

	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelector('${POPOVER} > ${ROWS}') !== null`);
	assert.equal(await asked(), 1);
	assert.match(await text(`${POPOVER} > section`), /^Context\d+% used/, "what Pi says stays above");
	assert.deepEqual(
		(await texts(`${ROWS} h3`)).map((head) => head.replace(/[\d.]+K?/g, "#")),
		["System prompt# sections#", "Tools# tools#", "Messages#"],
	);
	const group = `${ROWS} section:last-of-type`;
	assert.deepEqual(await texts(`${group} > details > div > div > :nth-child(2)`), ["3 results"]);
	await p.browser.click(FIGURE);
	await gone(POPOVER);

	await say("/compact briefly", 2);
	await p.browser.wait(`document.body.textContent.includes("Context compacted")`);
	const before = await asked();
	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelector('${POPOVER}') !== null && window.asked > ${before}`);
	await gone(ROWS);
	await p.browser.click(FIGURE);
	await say("Still there?", 3);
	const viewport = { deviceScaleFactor: 1, mobile: true };
	await p.browser.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 500, ...viewport });
	await p.browser.wait("innerWidth === 390");
	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelectorAll("${ROWS} h3").length === 3`);
	await p.browser.settled(POPOVER);
	const page = await p.browser.evaluate(
		`[document.querySelector('${POPOVER}').scrollHeight > 500, document.documentElement.scrollHeight]`,
	);
	assert.deepEqual(page, [true, 500], "the rows scroll in the popover, the page doesn't");
	await p.browser.call("Emulation.setDeviceMetricsOverride", { ...DESKTOP, ...viewport, mobile: false });
	await gone(POPOVER);
	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelectorAll("${ROWS} h3").length === 3`);

	const sizes = await texts(`${group} > div > :last-child, ${group} > details > summary > :last-child`);
	const totals = await texts(`${ROWS} h3 > :last-child`);
	await p.browser.evaluate(`document.querySelector("${ROWS} button").click()`);
	await p.browser.wait(`document.querySelector("[data-debug-context]") !== null`);
	const counted = (await texts("[data-debug-context] + div > div")).map((each) => each.replace(/^.*~| tokens$/g, ""));
	assert.equal(sizes.length, 3);
	assert.deepEqual(counted, [...totals.slice(0, 2), ...sizes], "the same sizes as in Session Info");
	await gone(POPOVER);
	assert.deepEqual(p.browser.errors, []);
});

it("leaves Pi's popover as it is without Session Info", { skip: BROWSER_SKIP }, async () => {
	await openSession(["Hello."], { leaveOut: ["debug"] });
	await say("Go on", 1);
	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelector('${POPOVER}') !== null`);
	await p.browser.settled(POPOVER);
	assert.match(await text(POPOVER), /^Context\d+% used/);
	assert.equal(await shown(ROWS), false);
	assert.deepEqual(p.browser.errors, []);
});

it("asks again when the connection ended before the answer came", { skip: BROWSER_SKIP }, async () => {
	await openSession(["Hello."]);
	await say("Go on", 1);
	await p.browser.evaluate("window.lose = true");
	await p.browser.click(FIGURE);
	await p.browser.wait(`document.querySelectorAll('${POPOVER} > ${ROWS} h3').length === 3`);
	assert.equal(await asked(), 2);
	assert.deepEqual(p.browser.errors, []);
});

it("shows its rows on a phone beside its neighbours, and after an apply", { skip: BROWSER_SKIP }, async () => {
	await openSession(["Hello."], {
		plugins: ["branch", "context", "footer", "limits", "speed", "theme"],
	});
	await say("Go on", 1);
	await p.browser.size(PHONE);
	const tap = async () => {
		await p.browser.settled(FIGURE);
		const { x, y, width, height } = await p.browser.box(FIGURE);
		await p.browser.call("Input.synthesizeTapGesture", { x: x + width / 2, y: y + height / 2 });
		await p.browser.wait(`document.querySelectorAll('${POPOVER} > ${ROWS} h3').length === 3`);
		assert.match(await text(POPOVER), /^Context\d+% used.*Cache hit rate/, "what Pi says stays above");
	};
	await tap();
	assert.match(await text(ROWS), /^System prompt/);

	const path = join(repository!.root, "context/messages.ts");
	await writeFile(path, (await readFile(path, "utf8")).replace('"System prompt"', '"Prompt"'));
	await p.server.apply(context);
	await gone(POPOVER);
	await tap();
	assert.match(await text(ROWS), /^Prompt/, "the page runs the new code");
	assert.deepEqual(p.browser.errors, []);
});
