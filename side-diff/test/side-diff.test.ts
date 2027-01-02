// An edit's card in a browser: a line number opens the file at that line as it is now, and in a narrow pane the two
// sides stand below each other. Its links and its layout are the page's, so it takes a page.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	ids,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const repository = await repositoryOf(["side-diff"]);
after(() => repository.remove());
const EDIT = '[data-transcript-step="edit"]';
const ALL = `${EDIT} section > button[aria-expanded]`;
const MARKED = `Number(document.querySelector("[data-files-line-mark]").dataset.filesLineMark)`;
const line = (at: number) => `const line${at} = ${at};\n`;
const FILE = Array.from({ length: 20 }, (_, at) => line(at + 1)).join("");

let p: OpenedPage;
afterEach(() => p?.close(context));

/** The steps of a run that wrote a file, then made line 2 of it four lines and changed lines 12 and 13. */
async function edited(viewport: typeof PHONE): Promise<void> {
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const script = [
		callAnswer("write", { path: "lines.ts", content: FILE }),
		callAnswer("edit", {
			path: "lines.ts",
			edits: [
				{ oldText: line(2), newText: `${line(2)}// one\n// two\n// three\n` },
				{ oldText: line(12) + line(13), newText: "const line12 = 'changed';\nconst line13 = 'changed';\n" },
			],
		}),
		"Done.",
	];
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Lines", workspace: things.pi, input: { model }, by },
		context,
	);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await p.browser.settled("[data-composer-field] [data-message]");
	await p.browser.evaluate(`document.querySelector("[data-composer-field] [data-message]").focus()`);
	await p.browser.call("Input.insertText", { text: "Go" });
	await p.browser.click("[data-composer-send]");
	await p.browser.wait(`document.querySelector("[data-transcript-answer-foot]") !== null`);
}

/** Opens the edit's step and shows all of its rows. */
async function shown(): Promise<void> {
	await p.browser.click("[data-transcript-activity]");
	await p.browser.settled(`${EDIT} button`);
	await p.browser.click(`${EDIT} button`);
	await p.browser.settled(ALL);
	// The step has unfolded: its rows still move until then, and a press lands on the line beside.
	await p.browser.settled(EDIT);
	await p.browser.click(ALL);
	await p.browser.wait(`document.querySelector('${ALL}[aria-expanded="true"]') !== null`);
}

/** The changed lines as they stand on the screen: each row's texts, from the left. */
const CHANGED = `(() => {
	const rows = new Map();
	for (const code of document.querySelectorAll('${EDIT} code:is([data-diff="remove"], [data-diff="add"])')) {
		const top = Math.round(code.getBoundingClientRect().top);
		rows.set(top, [...(rows.get(top) ?? []), code.textContent]);
	}
	return [...rows].sort(([one], [other]) => one - other).map(([, texts]) => texts);
})()`;

it("opens the file where a line of the old side is now", { skip: BROWSER_SKIP }, async () => {
	// As wide as two halves need.
	await edited({ ...PHONE, width: 700 });
	for (const [at, now] of [
		[11, 14],
		[12, 15],
	] as const) {
		await shown();
		await p.browser.click(`${EDIT} [data-side="old"] button[data-vantuh-line="${at}"]`);
		await p.browser.wait(`document.querySelector("[data-files-line-mark]") !== null`);
		assert.equal(await p.browser.evaluate(MARKED), now, `line ${at} of the old side`);
		await p.browser.back();
	}
});

it("shows the sides below each other on a phone", { skip: BROWSER_SKIP }, async () => {
	await edited(PHONE);
	await shown();
	assert.deepEqual(await p.browser.evaluate(CHANGED), [
		["// one"],
		["// two"],
		["// three"],
		["const line12 = 12;"],
		["const line13 = 13;"],
		["const line12 = 'changed';"],
		["const line13 = 'changed';"],
	]);
});
