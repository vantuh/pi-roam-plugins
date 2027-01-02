// Back to the chat in a browser: the Terminal command run again while its pane is shown, on a desktop and a phone, and
// Escape in the Steps and Changes panes and a terminal's `exit` on a desktop. The composer has the focus after.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, type OpenedPage, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { COMPOSER_FOCUSED, LIVE, openAt, run, shows } from "./session.ts";

let p: OpenedPage;

afterEach(() => p?.close(context));

for (const part of ["pi.transcript.steps", "pi.vcs.changes"]) {
	it(`Escape goes from ${part} to the chat`, { skip: BROWSER_SKIP }, async () => {
		p = await openAt(DESKTOP, part);
		await p.browser.evaluate(`document.activeElement?.blur()`);
		await p.browser.escape();
		await p.browser.wait(shows("transcript"));
		await p.browser.wait(COMPOSER_FOCUSED);
		assert.deepEqual(p.browser.errors, []);
	});
}

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const) {
	it(
		`The Terminal command goes from the Terminals pane to the chat on a ${name}`,
		{ skip: BROWSER_SKIP },
		async () => {
			p = await openAt(viewport, "pi.terminals.pane");
			await run(p, "Terminal (new if none)");
			await p.browser.wait(shows("transcript"));
			await p.browser.wait(COMPOSER_FOCUSED);
			assert.deepEqual(p.browser.errors, []);
		},
	);
}

it("A terminal that ends under the keys goes to the chat", { skip: BROWSER_SKIP }, async () => {
	p = await openAt(DESKTOP, "pi.terminals.pane");
	const button = "[data-terminals-empty] button[data-terminals-new]:not(:disabled)";
	await p.browser.wait(`document.querySelector('${button}') !== null`);
	await p.browser.click(button);
	await p.browser.wait(`document.querySelector('${LIVE}') !== null`);
	await p.browser.type(LIVE, "exit");
	await p.browser.enter();
	await p.browser.wait(shows("transcript"));
	await p.browser.wait(COMPOSER_FOCUSED);
	assert.deepEqual(p.browser.errors, []);
});

it("Escape typed into a field of the pane stays there", { skip: BROWSER_SKIP }, async () => {
	p = await openAt(DESKTOP, "pi.vcs.changes");
	await p.browser.evaluate(`(() => {
		const field = document.createElement("textarea");
		document.querySelector('[data-pane="side:pi.vcs.changes"]').append(field);
		field.focus();
	})()`);
	await p.browser.escape();
	assert.equal(await p.browser.evaluate(shows("side:pi.vcs.changes")), true);
	await p.browser.evaluate(`document.activeElement.blur()`);
	await p.browser.escape();
	await p.browser.wait(shows("transcript"));
	assert.deepEqual(p.browser.errors, []);
});

it(
	"Escape does nothing on a phone, where the closed drawer is a dialog on the page",
	{ skip: BROWSER_SKIP },
	async () => {
		p = await openAt(PHONE, "pi.transcript.steps");
		await p.browser.evaluate(`document.activeElement?.blur()`);
		await p.browser.escape();
		assert.equal(await p.browser.evaluate(shows("side:pi.transcript.steps")), true);
		assert.deepEqual(p.browser.errors, []);
	},
);
