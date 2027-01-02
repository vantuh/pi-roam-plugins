// The two commands and what they open, in a browser: a person's keybindings.json finds them under the names of the
// plugins they came from, their panes take the whole width, and each does without the other's pane.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, type OpenedPage } from "@earendil-works/pi-roam/v1/testing";
import { COMPOSER_FOCUSED, OPEN_MENU, openAt, run, shows, TERMINAL_FOCUSED } from "./session.ts";

let p: OpenedPage;
afterEach(() => p?.close(context));

const CHANGES = "side:pi.vcs.changes";
const TERMINALS = "side:pi.terminals.pane";

async function press(key: string, modifiers = 0): Promise<void> {
	const event = {
		key,
		code: `Key${key.toUpperCase()}`,
		windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
		modifiers,
	};
	await p.browser.call("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
}

/** Cmd+A, then a letter. */
async function keys(letter: string): Promise<void> {
	await press("a", 4);
	await press(letter);
}

/** `pane` has all the room the session has beside the sidebar. */
async function wide(pane: string): Promise<void> {
	const [body, area] = [await p.browser.box(`[data-pane="${pane}"]`), await p.browser.box("[data-coding-area]")];
	assert.ok(body.width > area.width - 40 && body.height > area.height - 80, JSON.stringify([body, area]));
}

it("a key binding finds both commands by the names of the plugins they came from", { skip: BROWSER_SKIP }, async () => {
	p = await openAt(DESKTOP, undefined, { ownServer: "it writes the Pi's keybindings.json" });
	const bindings = {
		"vantuh.terminal-keys.terminal": { add: ["mod+a t"] },
		"vantuh.changes-key.open": { add: ["mod+a g"] },
	};
	writeFileSync(join(p.server.dataDir, "keybindings.json"), JSON.stringify(bindings));
	// Pi Roam reads the file live: tried until it has.
	await p.browser.wait(COMPOSER_READY);
	await within(async () => {
		await keys("g");
		return p.browser.evaluate<boolean>(shows(CHANGES));
	});
	await wide(CHANGES);
	await keys("g");
	await p.browser.wait(shows("transcript"));
	await p.browser.wait(COMPOSER_FOCUSED);
	await keys("t");
	await p.browser.wait(TERMINAL_FOCUSED);
	// Pi Roam's pane goes to the address of its new terminal a moment after it shows it, also when one has left by then.
	await p.browser.wait(`location.pathname.includes("/~side/pi.terminals.pane/")`);
	await wide(TERMINALS);
	await keys("t");
	await p.browser.wait(shows("transcript"));
	await p.browser.wait(COMPOSER_FOCUSED);
	assert.deepEqual(p.browser.errors, []);
});

const COMPOSER_READY = `document.querySelector("[data-composer-field]") !== null`;

async function within(done: () => Promise<boolean>): Promise<void> {
	while (!(await done())) await new Promise((next) => setTimeout(next, 200));
}

it("Changes opens side by side, once, and is looked for only while it is shown", { skip: BROWSER_SKIP }, async (t) => {
	const folder = realpathSync(mkdtempSync(join(tmpdir(), "panes-")));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	execFileSync("git", ["init", "-q", folder]);
	writeFileSync(join(folder, "a.txt"), "one\n");
	p = await openAt(DESKTOP, undefined, { folder });
	const looks = () =>
		p.browser.evaluate<number>(`(async () => {
		const own = Element.prototype.querySelectorAll;
		let looks = 0;
		Element.prototype.querySelectorAll = function (selector) {
			if (selector.includes("data-vcs-layout")) looks++;
			return own.call(this, selector);
		};
		const chat = document.querySelector("[data-coding-area]");
		for (let word = 0; word < 20; word++) {
			const span = document.createElement("span");
			chat.append(span);
			await new Promise(requestAnimationFrame);
			span.remove();
		}
		Element.prototype.querySelectorAll = own;
		return looks;
	})()`);
	const layout = (name: string) => `document.querySelector('[data-vcs-layout="${name}"][data-pressed]') !== null`;
	await p.browser.wait(COMPOSER_READY);
	assert.equal(await looks(), 0);
	await run(p, "Open changes");
	await p.browser.wait(layout("split"));
	assert.notEqual(await looks(), 0);
	await p.browser.click('[data-vcs-layout="unified"]');
	await p.browser.wait(layout("unified"));
	await run(p, "Open changes");
	await p.browser.wait(shows("transcript"));
	assert.equal(await looks(), 0);
	await run(p, "Open changes");
	await p.browser.wait(shows(CHANGES));
	assert.equal(await p.browser.evaluate(layout("unified")), true);
	assert.deepEqual(p.browser.errors, []);
});

for (const [off, gone, other, pane] of [
	["terminals", "Terminal (new if none)", "Open changes", CHANGES],
	["vcs", "Open changes", "Terminal (new if none)", TERMINALS],
] as const)
	it(`does without Pi Roam's ${off} plugin`, { skip: BROWSER_SKIP }, async () => {
		p = await openAt(DESKTOP, undefined, { leaveOut: [off] });
		await p.browser.evaluate(OPEN_MENU);
		await p.browser.wait(`document.querySelector('[data-command-row="${other}"]') !== null`);
		assert.equal(await p.browser.evaluate(`document.querySelector('[data-command-row="${gone}"]') === null`), true);
		await p.browser.click(`[data-command-row="${other}"]`);
		await p.browser.wait(shows(pane));
		assert.deepEqual(p.browser.errors, []);
	});
