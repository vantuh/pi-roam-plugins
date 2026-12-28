// The speaker in a browser: it stands under a finished answer, and its first press asks before anything is downloaded.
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
const FOOT = "[data-transcript-answer-foot]";
const SHEET = "[data-vantuh-read-aloud-set-up]";

let p: OpenedPage;
afterEach(() => p?.close(context));

it("asks before it downloads the voices", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script: ["Усі тести пройшли. All tests pass."] },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: { model }, by },
		context,
	);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	const field = "[data-composer-field] [data-message]";
	await p.browser.settled(field);
	await p.browser.type(field, "Fix it");
	await p.browser.enter();
	// Waited for, not settled: the row under an answer stays dimmed until it is used.
	await p.browser.wait(`document.querySelector('${FOOT} [data-vantuh-read-aloud]') !== null`);
	await p.browser.click(`${FOOT} [data-vantuh-read-aloud] button`);
	await p.browser.settled(SHEET);
	assert.match(await p.browser.text(SHEET), /400 MB[\s\S]*OpenRAIL-M[\s\S]*Accept and download/);
	assert.equal(await p.browser.evaluate(`document.querySelector('${SHEET}').dataset.vantuhReadAloudSetUp`), "missing");
	assert.deepEqual(p.browser.errors, []);
});
