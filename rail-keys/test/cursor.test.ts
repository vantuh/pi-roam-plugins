// The sidebar's sessions cursor in a browser: step, go in, go back, and what it leaves alone once the person moved on.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const repository = await repositoryOf(["rail-keys"]);
after(() => repository.remove());

let p: OpenedPage;
let one: WorkspaceId;
let two: WorkspaceId;

const row = (session: WorkspaceId) => `[data-coding-row="${session}"]`;
const field = (session: WorkspaceId) => `[data-coding-session="${session}"] [data-composer-field] [contenteditable]`;
const OTHER = '[aria-label$="your settings"]';
/** In the sidebar itself, below the rows: Tab passes it on the way to them. */
const FOOT = 'button[aria-label="Settings"]';
const focused = (selector: string) => p.browser.wait(`document.activeElement?.matches('${selector}')`);
const press = (key: string) => p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key, code: key });

/** Picks the command in Pi's command menu: the focus is on the shown session's row after. */
async function command(): Promise<void> {
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 4 });
	await focused('[role="dialog"] input');
	await p.browser.call("Input.insertText", { text: "Sessions cursor" });
	await p.browser.wait(
		`document.querySelector('[role="option"][data-highlighted]')?.innerText.startsWith("Sessions cursor")`,
	);
	await p.browser.enter();
	await focused("[data-coding-row]");
}

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const session = (name: string) =>
			things.makeWorkspace({ kind: SessionWorkspace.name, name, workspace: things.pi, input: {}, by }, context);
		// The newest stands first.
		two = await session("Two");
		one = await session("One");
		await p.open(`/at/w/${one}?app=${CodingApp}`);
		await focused(field(one));
	});
	afterEach(() => p?.close(context));
}

it("steps through the sessions, goes into one and back to where it came from", { skip: BROWSER_SKIP }, async () => {
	await p.browser.evaluate(`document.querySelector('${OTHER}').focus()`);
	await command();
	await focused(row(one));
	await press("ArrowDown");
	await focused(row(two));
	await p.browser.wait(`document.querySelector('${field(two)}') !== null`);
	// The opened session took no focus.
	await focused(row(two));
	await p.browser.escape();
	await focused(OTHER);
	await command();
	await p.browser.enter();
	await focused(field(two));
	assert.deepEqual(p.browser.errors, []);
});

it("takes no focus from what was pressed after Enter", { skip: BROWSER_SKIP }, async () => {
	await command();
	// Before the session's message field is there.
	await p.browser.evaluate(`{
		const row = document.querySelector('${row(two)}');
		row.focus();
		row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
		const other = document.querySelector('${OTHER}');
		other.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		other.focus();
	}`);
	await p.browser.wait(`document.querySelector('${field(two)}')?.checkVisibility() === true`);
	await new Promise((resolve) => setTimeout(resolve, 500));
	await focused(OTHER);
});

it("goes back to where the person came from this time, without the command too", { skip: BROWSER_SKIP }, async () => {
	await command();
	await p.browser.enter();
	await focused(field(one));
	for (const passed of [OTHER, FOOT, row(one)])
		await p.browser.evaluate(`document.querySelector('${passed}').focus()`);
	// The command menu, opened and closed again, isn't where they came from.
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 4 });
	await focused('[role="dialog"] input');
	await p.browser.escape();
	await focused(row(one));
	await p.browser.escape();
	await focused(OTHER);
});
