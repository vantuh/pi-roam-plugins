// Interrupt in a browser, with its Stop held back on the way to the session: it says that it waits, sends only what
// stood there, and says when the Stop failed. It is about the real composer, so it takes the whole page.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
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

const repository = await repositoryOf(["send-modes"]);
after(() => repository.remove());
const FIELD = "[data-composer-field] [data-message]";
const SPLIT = "[data-vantuh-send-modes]";
const ALERT = "[data-composer-field] [role=alert]";
/** A run that goes on until it is stopped. */
const BUSY = callAnswer("codemode", { code: '// @options: {"timeout_ms": 60000}\nwhile (true) {}' });

/** Holds back the page's Stop, its next call once `holding`, until `letGo()`; `dropped()` ends the link instead. */
const HOLD_THE_STOP = `(() => {
	const send = WebSocket.prototype.send;
	// Chord's frames: the first byte's low bits are the kind, 3 a call.
	const isCall = (data) => (new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0)[0] & 31) === 3;
	window.held = undefined;
	WebSocket.prototype.send = function (data) {
		if (!window.holding || !isCall(data)) return send.call(this, data);
		window.holding = false;
		window.held = [this, data];
	};
	window.letGo = () => send.call(...window.held);
	window.dropped = () => window.held[0].close();
})()`;

let p: OpenedPage;
let session: WorkspaceId;

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const provider = await testModelProvider(
			p.server,
			{ workspace: things.pi, by: { ...by, name: p.as.name }, script: [BUSY, "Answered."] },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Login", workspace: things.pi, input: { model }, by },
			context,
		);
		await p.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: HOLD_THE_STOP });
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await p.browser.settled(FIELD);
		await p.browser.evaluate(`document.querySelector("${FIELD}").focus()`);
		await write("Go");
		await p.browser.enter();
		await p.browser.settled(SPLIT);
		await write("Do this instead");
		await p.browser.click(`${SPLIT} > button:last-of-type`);
		await p.browser.settled('[data-vantuh-send-mode="interrupt"]');
		await p.browser.click('[data-vantuh-send-mode="interrupt"]');
		await p.browser.wait(`document.querySelector('[data-vantuh-send-mode="interrupt"]') === null`);
		await p.browser.wait(`document.activeElement?.matches("${FIELD}")`);
		await p.browser.evaluate("void (window.holding = true)");
	});
	afterEach(() => p?.close(context));
}

const write = (text: string) => p.browser.call("Input.insertText", { text });
/** What the person said, message by message. */
const said = () =>
	p.browser.evaluate(
		`[...document.querySelectorAll('[data-transcript-user="own"] p')].map((each) => each.textContent)`,
	);

const reads = (what: string, text: string) =>
	p.browser.wait(`document.querySelector('${what}')?.textContent === "${text}"`);

it("says that it waits, and sends only what stood there", { skip: BROWSER_SKIP }, async () => {
	await p.browser.enter();
	await reads(SPLIT, "Stopping…");
	await write(", then again: Do this instead");
	// It doesn't reach the run that is being stopped.
	await p.browser.enter();
	await p.browser.evaluate("window.letGo()");
	await p.browser.wait(`document.body.textContent.includes("Answered.")`);
	assert.deepEqual(await said(), ["Go", "Do this instead"]);
	assert.equal(await p.browser.text(FIELD), ", then again: Do this instead");
	assert.deepEqual(p.browser.errors, []);
});

it("goes on in the session opened again meanwhile", { skip: BROWSER_SKIP }, async () => {
	await p.browser.enter();
	await reads(SPLIT, "Stopping…");
	await p.browser.evaluate(
		`[...document.querySelectorAll("a, button")].find((each) => each.textContent === "New").click()`,
	);
	await p.browser.wait(`document.querySelector("${SPLIT}") === null`);
	await p.browser.click(`[data-coding-row="${session}"]`);
	await reads(SPLIT, "Stopping…");
	await p.browser.settled(FIELD);
	await p.browser.evaluate(`document.querySelector("${FIELD}").focus()`);
	await write(" and that");
	await p.browser.evaluate("window.letGo()");
	await p.browser.wait(`document.body.textContent.includes("Answered.")`);
	assert.deepEqual(await said(), ["Go", "Do this instead"]);
	assert.equal(await p.browser.text(FIELD).then((text) => text.trim()), "and that");
	assert.deepEqual(p.browser.errors, []);
});

it("sends nothing when the Stop fails, and says so", { skip: BROWSER_SKIP }, async () => {
	await p.browser.enter();
	await reads(SPLIT, "Stopping…");
	await p.browser.evaluate("window.dropped()");
	await reads(SPLIT, "Interrupt");
	assert.deepEqual(await said(), ["Go"]);
	assert.equal(await p.browser.text(FIELD), "Do this instead");
	assert.match(await p.browser.text(ALERT), /^Couldn't stop the run, so your message wasn't sent/);
});

it("sends nothing when the message changed meanwhile, and says so", { skip: BROWSER_SKIP }, async () => {
	await p.browser.enter();
	await reads(SPLIT, "Stopping…");
	await p.browser.evaluate(`document.execCommand("delete")`);
	await p.browser.evaluate("window.letGo()");
	await p.browser.wait(`document.querySelector("${ALERT}") !== null`);
	assert.match(await p.browser.text(ALERT), /^The run stopped, but your message changed meanwhile/);
	assert.deepEqual(await said(), ["Go"]);
	assert.equal(await p.browser.text(FIELD), "Do this instea");
	await p.browser.enter();
	await p.browser.wait(`document.body.textContent.includes("Answered.")`);
	assert.equal(await p.browser.evaluate(`document.querySelector("${ALERT}")`), null);
});
