// Back to the chat in a browser: the Terminal command run again while its pane is shown, on a desktop and a phone, and
// Escape in the Steps and Changes panes and a terminal's `exit` on a desktop. The composer has the focus after.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

const PLUGINS = ["../", "../../changes-key/", "../../terminal-keys/"].map((folder) =>
	fileURLToPath(new URL(folder, import.meta.url)),
);

let p: OpenedPage;

afterEach(() => p?.close(context));

/** Opens a new session with side entry `part` shown, sized as `viewport`. */
async function openAt(viewport: typeof DESKTOP, part: string): Promise<void> {
	p = await openPage({ plugins: PLUGINS, as: owner, viewport }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const session: WorkspaceId = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: {}, by },
		context,
	);
	await p.open(`/w/${things.pi}/${session}/-/~side/${part}?app=${CodingApp}`);
	await p.browser.wait(shows(`side:${part}`));
}

const shows = (pane: string) => `document.querySelector('[data-coding-area="${pane}"]') !== null`;
const COMPOSER_FOCUSED = `document.activeElement?.closest("[data-composer-field]") != null`;

for (const part of ["pi.transcript.steps", "pi.vcs.changes"]) {
	it(`Escape goes from ${part} to the chat`, { skip: BROWSER_SKIP }, async () => {
		await openAt(DESKTOP, part);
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
			await openAt(viewport, "pi.terminals.pane");
			await p.browser.evaluate(
				`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", metaKey: true, bubbles: true, cancelable: true }))`,
			);
			await p.browser.click(`[data-command-row="Terminal (new if none)"]`);
			await p.browser.wait(shows("transcript"));
			await p.browser.wait(COMPOSER_FOCUSED);
			assert.deepEqual(p.browser.errors, []);
		},
	);
}

it("A terminal that ends under the keys goes to the chat", { skip: BROWSER_SKIP }, async () => {
	await openAt(DESKTOP, "pi.terminals.pane");
	const button = "[data-terminals-empty] button[data-terminals-new]:not(:disabled)";
	await p.browser.wait(`document.querySelector('${button}') !== null`);
	await p.browser.click(button);
	const live = '[data-terminal-state="connected"] [data-terminal-input]';
	await p.browser.wait(`document.querySelector('${live}') !== null`);
	await p.browser.type(live, "exit");
	await p.browser.enter();
	await p.browser.wait(shows("transcript"));
	await p.browser.wait(COMPOSER_FOCUSED);
	assert.deepEqual(p.browser.errors, []);
});
