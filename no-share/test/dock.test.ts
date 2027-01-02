// The page without Share in a browser: in the session's dock no chip and no room kept for its line, while the button of the
// agents' temporary Admin still shows as long as they hold it; and no line for it in the command menu.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, NO_TIME, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	type TestThings,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const repository = await repositoryOf(["no-share"]);
after(() => repository.remove());

let p: OpenedPage;
let things: TestThings;
let session: WorkspaceId;

const visible = (selector: string) => `document.querySelector('${selector}')?.checkVisibility() === true`;
/** The room the transcript keeps at its end for the dock's line. */
const ROOM = `getComputedStyle(document.querySelector("[data-transcript-scroller]")).getPropertyValue("--transcript-dock-overlap")`;

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
		things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: {}, by },
			context,
		);
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await p.browser.wait(visible("[data-composer-field]"));
	});
	afterEach(() => p?.close(context));
}

it("draws no chip and keeps no room for it", { skip: BROWSER_SKIP }, async () => {
	// The chip came a moment after the session, once who is here was known.
	await new Promise((resolve) => setTimeout(resolve, 1500));
	assert.equal(await p.browser.evaluate(`document.querySelector("[data-coding-here]") === null`), true);
	assert.equal(await p.browser.evaluate(ROOM), "");
	assert.deepEqual(p.browser.errors, []);
});

it("shows the agents' temporary Admin, in its line above the composer", { skip: BROWSER_SKIP }, async () => {
	await things.elevate(
		{
			workspace: things.pi,
			party: { kind: "agent", session: session as string as SessionId },
			until: NO_TIME,
			by: { kind: "person", person: p.as.person },
		},
		context,
	);
	await p.browser.wait(visible("[data-coding-elevated]"));
	assert.notEqual(await p.browser.evaluate(ROOM), "");
	// Kept by the empty mark, which shows nothing.
	assert.equal(await p.browser.evaluate(visible("[data-coding-here]")), false);
	assert.deepEqual(p.browser.errors, []);
});

it("leaves no empty line in the command menu", { skip: BROWSER_SKIP }, async () => {
	await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 4 });
	await p.browser.wait(`document.activeElement?.matches('[role="dialog"] input')`);
	await p.browser.call("Input.insertText", { text: "share" });
	await p.browser.wait(`document.querySelector('[data-command-row="Share…"]') !== null`);
	assert.equal(
		await p.browser.evaluate(`document.querySelector('[data-command-row="Share…"]').parentElement.checkVisibility()`),
		false,
	);
});
