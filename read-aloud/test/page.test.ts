// The speaker in a browser: it stands under a finished answer, and its first press asks before anything is downloaded.
// And the speed's slider: it moves without saving and saves once let go.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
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
import { repositoryOf } from "../../projects/test/repository.ts";

const repository = await repositoryOf(["read-aloud"]);
after(() => repository.remove());
const FOOT = "[data-transcript-answer-foot]";
const SHEET = "[data-vantuh-read-aloud-set-up]";

let p: OpenedPage;
afterEach(() => p?.close(context));

it("asks before it downloads the voices", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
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

it("saves the speed once its slider is let go", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	const settings = `/?app=${CodingApp}&modal=pi.chrome.me/preferences`;
	const slider = "[data-vantuh-read-aloud-speed]";
	const shown = `document.querySelector('${slider}')?.getAttribute("aria-valuetext")`;
	await p.open(settings);
	await p.browser.settled(slider);
	assert.equal(await p.browser.evaluate(shown), "1.05×");
	const { x, y, width } = await p.browser.box(slider);
	await p.browser.drag(slider, x + width - 1, y, async () => {
		assert.equal(await p.browser.evaluate(shown), "2.00×", "it follows the pointer");
	});
	await p.browser.wait(`${shown} === "2.00×"`);
	await p.open(settings);
	await p.browser.settled(slider);
	await p.browser.wait(`${shown} === "2.00×"`);
	assert.deepEqual(p.browser.errors, []);
});
