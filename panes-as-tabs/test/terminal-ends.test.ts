// What becomes of a terminal whose program ends while it is shown, in a browser on a real shell: it goes with its tab
// only where a person opened it and nothing went wrong; else what it printed stays, also when the key is used again.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import {
	COMPOSER_FOCUSED,
	type InSession,
	LIVE,
	openAt,
	openTerminal,
	run,
	shows,
	TERMINAL_FOCUSED,
} from "./session.ts";

const KEY = "Terminal (new if none)";
const SHOWN_ENDED = `document.querySelector('[data-terminal-state="ended"]')?.getClientRects().length > 0`;
const LISTED = `document.querySelectorAll("[data-terminals-item]").length`;

let p: InSession;
afterEach(() => p?.close(context));

/** A session on a desktop that shows its one terminal, opened by `opener`, with the focus in it. */
async function at(opener: "person" | "agent", viewport = DESKTOP): Promise<string> {
	p = await openAt(viewport);
	const terminal = await openTerminal(p, opener);
	await run(p, KEY);
	await p.browser.wait(TERMINAL_FOCUSED);
	return terminal;
}

async function type(line: string): Promise<void> {
	await p.browser.type(LIVE, line);
	await p.browser.enter();
}

/** Ctrl+D as a Ukrainian keyboard gives it. */
async function ctrlD(): Promise<void> {
	const key = { key: "в", code: "KeyD", windowsVirtualKeyCode: 68, modifiers: 2 };
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...key });
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

async function closes(): Promise<void> {
	await p.browser.wait(shows("transcript"));
	await p.browser.wait(COMPOSER_FOCUSED);
	assert.equal(await p.browser.evaluate(`document.querySelector("[data-terminals-pane]") === null`), true);
	assert.deepEqual(p.browser.errors, []);
}

async function stays(): Promise<void> {
	await p.browser.wait(SHOWN_ENDED);
	// Longer than a removal may take.
	await new Promise((next) => setTimeout(next, 2_500));
	assert.equal(await p.browser.evaluate(SHOWN_ENDED), true);
	assert.equal(await p.browser.evaluate(shows("side:pi.terminals.pane")), true);
	assert.deepEqual(p.browser.errors, []);
}

it("a person's terminal that ends well goes with its tab", { skip: BROWSER_SKIP }, async () => {
	await at("person");
	await type("exit 0");
	await closes();
});

it("Ctrl+D closes a person's terminal after a command that failed too", { skip: BROWSER_SKIP }, async () => {
	await at("person");
	await type("false; echo la''st");
	await type("false");
	await p.browser.wait(`document.querySelector("[data-terminal-screen]").textContent.includes("last")`);
	await ctrlD();
	await closes();
});

it(
	"a person's terminal that ends in an error stays, and the key opens a new one beside it",
	{ skip: BROWSER_SKIP },
	async () => {
		const failed = await at("person");
		await type("echo oh''no; exit 3");
		await stays();
		assert.match(await p.browser.evaluate(`document.querySelector("[data-terminals-exit]").textContent`), /3/);
		assert.match(await p.browser.evaluate(`document.querySelector("[data-terminal-screen]").textContent`), /ohno/);
		await run(p, KEY);
		await p.browser.wait(shows("transcript"));
		await p.browser.wait(COMPOSER_FOCUSED);
		await run(p, KEY);
		await p.browser.wait(TERMINAL_FOCUSED);
		assert.equal(await p.browser.evaluate(LISTED), 2);
		assert.equal(
			await p.browser.evaluate(
				`document.querySelector('[data-terminals-item="${failed}"][data-terminals-ended]') !== null`,
			),
			true,
		);
		// The new one ends well: it alone goes.
		await type("exit 0");
		await closes();
	},
);

for (const [name, line] of [
	["well", "exit 0"],
	["in an error", "exit 3"],
])
	it(`an agent's terminal that ends ${name} stays`, { skip: BROWSER_SKIP }, async () => {
		await at("agent");
		await type(line!);
		await stays();
	});

it(
	"on a phone an ended terminal stays, and the key replaces only one with nothing left to read",
	{ skip: BROWSER_SKIP },
	async () => {
		const first = await at("person", PHONE);
		await type("exit 0");
		await stays();
		await run(p, KEY);
		await p.browser.wait(shows("transcript"));
		await run(p, KEY);
		await p.browser.wait(TERMINAL_FOCUSED);
		assert.equal(await p.browser.evaluate(`document.querySelector('[data-terminal="${first}"]') === null`), true);
		await type("exit 3");
		await stays();
		await run(p, KEY);
		await p.browser.wait(shows("transcript"));
		await run(p, KEY);
		await p.browser.wait(shows("side:pi.terminals.pane"));
		await stays();
	},
);
