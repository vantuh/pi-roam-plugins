// The context figure in a browser: a run's steps move it without asking the session's worker, which goes through the
// whole context for each answer; opening it asks. What the page sends is the point, so it takes the whole page.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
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
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const FIELD = "[data-composer-field] [data-message]";
const METER = "[data-vantuh-context] button";
const STEP = callAnswer("codemode", { code: `return "${"x".repeat(4000)}";` });

/**
 * Counts the page's calls of this plugin's object in `window.asked`, off Chord's frames: the kind in the first byte's
 * low bits (1 a hold: its id, its contract; 3 a call: its id, its hold's id), numbers in LEB128.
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
		if ((bytes[0] & 31) === 1 && new TextDecoder().decode(bytes).includes("vantuh.context.breakdown")) holds.add(id);
		if ((bytes[0] & 31) === 3 && holds.has(number())) window.asked++;
		send.call(this, data);
	};
})()`;

let repository: Awaited<ReturnType<typeof repositoryOf>> | undefined;
let p: OpenedPage;
afterEach(async () => {
	await p?.close(context);
	await repository?.remove();
});

const figure = () => p.browser.text(METER);

/** Sends a message and waits until `answers` answers are there. */
async function ask(answers: number): Promise<void> {
	await p.browser.settled(FIELD);
	await p.browser.evaluate(`document.querySelector("${FIELD}").focus()`);
	await p.browser.call("Input.insertText", { text: "Go on" });
	await p.browser.enter();
	await p.browser.wait(`document.querySelectorAll("[data-transcript-answer-foot]").length === ${answers}`);
}

it("follows a run without asking for the breakdown, until it is opened", { skip: BROWSER_SKIP }, async () => {
	// Pi Roam has a plugin folder named `context` too, so not from this one.
	repository = await repositoryOf(["context"]);
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script: ["Hello.", STEP, STEP, STEP, "Done."] },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Steps", workspace: things.pi, input: { model }, by },
		context,
	);
	await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: COUNT_ASKS });
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await ask(1);
	// Without the ≈ of an estimate: an answer has counted it.
	await p.browser.wait(`/^[^≈]*K\\/128K$/.test(document.querySelector("${METER}")?.textContent ?? "")`);
	const before = await figure();
	const asked = await p.browser.evaluate<number>("window.asked");

	await ask(2);
	assert.notEqual(await figure(), before);
	assert.equal(await p.browser.evaluate("window.asked"), asked);

	await p.browser.click(METER);
	await p.browser.wait(`document.body.textContent.includes("System prompt")`);
	assert.equal(await p.browser.evaluate("window.asked"), asked + 1);
	assert.deepEqual(p.browser.errors, []);
});
