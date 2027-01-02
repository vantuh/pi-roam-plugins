// The row of pictures in a browser: under the answer they led to, beside `read-aloud`'s speaker, wide and on a phone, with
// their files long deleted; the viewer; and an answer far above what the page holds. The transcript, its list and its
// history are Pi Roam's own, so it takes the whole page.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, it } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	callsAnswer,
	DESKTOP,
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

const repository = await repositoryOf(["pictures", "read-aloud"]);
after(() => repository.remove());
const FOOT = "[data-transcript-answer-foot]";
const ROW = "[data-vantuh-pictures]";
const VIEWER = "[data-vantuh-pictures-viewer]";
const FIELD = "[data-composer-field] [data-message]";

let p: OpenedPage;
let folder: string;
afterEach(async () => {
	await p?.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** A plain grey PNG. */
function png(width: number, height: number): Buffer {
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const size = Buffer.alloc(4);
		const sum = Buffer.alloc(4);
		size.writeUInt32BE(data.length);
		sum.writeUInt32BE(crc32(body));
		return Buffer.concat([size, body, sum]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head[8] = 8;
	const row = Buffer.alloc(width + 1, 120);
	row[0] = 0;
	const rows = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", head),
		chunk("IDAT", rows),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

/** How wide picture `at` is, by which it is told from the others; every third is a phone's. */
const widthOf = (at: number) => (at % 3 === 2 ? 390 : 1200) + at;

const pathOf = (at: number) => join(folder, `${at}.png`);

/**
 * Opens a session whose agent answers as `script`, made once the pictures lie there, and asks it once for each turn: its
 * address, and the entry of its first answer.
 */
async function answered(
	viewport: typeof DESKTOP,
	turns: number,
	script: () => readonly string[],
): Promise<{ readonly address: string; readonly first: string }> {
	folder = await mkdtemp(join(tmpdir(), "pictures-"));
	for (let at = 0; at < 9; at++) await writeFile(pathOf(at), png(widthOf(at), at % 3 === 2 ? 844 : 750));
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name }, script: script() },
		context,
	);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: { model }, by },
		context,
	);
	const address = `/at/w/${session}?app=${CodingApp}`;
	await p.open(address);
	for (let turn = 1; turn <= turns; turn++) {
		await p.browser.settled(FIELD);
		await p.browser.evaluate(`document.querySelector('${FIELD}').focus()`);
		await p.browser.call("Input.insertText", { text: "Go on" });
		await p.browser.click("[data-composer-send]");
		await p.browser.wait(`document.querySelectorAll('${FOOT}').length === ${turn}`);
	}
	const anchor = await p.browser.evaluate<string>(
		`document.querySelector('${FOOT}').closest("[data-scroll-anchor]").dataset.scrollAnchor`,
	);
	// Nothing but the conversation has them now, and the page starts over.
	await rm(folder, { recursive: true });
	await p.open(address);
	await p.browser.wait(`document.querySelector('${FOOT}') !== null`);
	return { address, first: anchor.replace("entry:", "") };
}

/** The pictures drawn in the row, by their place, once they are all there. */
const shown = async (): Promise<readonly number[]> => {
	const drawn = `[...document.querySelectorAll('${ROW} [data-vantuh-picture]')].filter((each) => each.offsetWidth > 0)`;
	await p.browser.wait(`${drawn}.length > 0 && ${drawn}.every((each) => each.dataset.state === "shown")`);
	return p.browser.evaluate(`${drawn}.map((each) => Number(each.dataset.vantuhPicture))`);
};

/** Waits until the viewer shows picture `at` itself, not its small copy. */
const large = (at: number) =>
	p.browser.wait(`document.querySelector('${VIEWER} [data-current] img')?.naturalWidth === ${widthOf(at)}`);

const nine = () => [
	...Array.from({ length: 9 }, (_, at) => callAnswer("read", { path: pathOf(at) })),
	"All nine look right.",
	"Nothing to look at.",
];

it(
	"stands under its own answer, beside the speaker, and opens each picture large",
	{ skip: BROWSER_SKIP },
	async () => {
		await answered(DESKTOP, 2, nine);
		assert.deepEqual(await shown(), [3, 4, 5, 6, 7, 8]);
		const count = (selector: string) => p.browser.evaluate(`document.querySelectorAll('${selector}').length`);
		assert.equal(await count(ROW), 1, "the second answer has no pictures");
		assert.equal(await count(`${ROW} + ${FOOT}`), 1);
		await p.browser.wait(`document.querySelectorAll('${FOOT} [data-vantuh-read-aloud]').length === 2`);

		await p.browser.click(`${ROW} [data-vantuh-picture="4"]`);
		for (const at of [4, 5, 6, 7, 8, 0, 1, 2, 3]) {
			await large(at);
			await p.browser.click(`${VIEWER} [data-direction="next"]`);
		}
		await large(4);
		await p.browser.click(`${VIEWER} [aria-label="Close"]`);
		await p.browser.wait(`document.querySelector('${VIEWER}') === null`);
		assert.equal(await p.browser.evaluate(`document.activeElement?.dataset.vantuhPicture`), "4");
		assert.deepEqual(p.browser.errors, []);
	},
);

it("shows three on a phone and the rest behind a count, and Back closes", { skip: BROWSER_SKIP }, async () => {
	await answered(PHONE, 1, nine);
	assert.deepEqual(await shown(), [6, 7, 8]);
	const more = `[...document.querySelectorAll('${ROW} button')].filter((each) => each.offsetWidth > 0)[0]`;
	assert.deepEqual(await p.browser.evaluate(`[${more}.textContent, ${more}.ariaLabel]`), [
		"+6",
		"Show all 9 pictures",
	]);
	assert.ok(await p.browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`));
	// A container of the row's own has Safari throw the reader by screens as rows are drawn above (`AGENTS.md`).
	assert.equal(await p.browser.evaluate(`getComputedStyle(document.querySelector('${ROW}')).containerType`), "normal");
	await p.browser.evaluate(`${more}.click()`);
	await large(0);
	await p.browser.back();
	await p.browser.wait(`document.querySelector('${VIEWER}') === null`);
	assert.deepEqual(await shown(), [6, 7, 8]);
	assert.deepEqual(p.browser.errors, []);
});

it("finds the pictures of an answer far above what the page holds", { skip: BROWSER_SKIP }, async () => {
	const many = callsAnswer(Array.from({ length: 180 }, () => ({ tool: "read", args: { path: "none" } })));
	const { address, first } = await answered(DESKTOP, 3, () => [
		callAnswer("read", { path: pathOf(1) }),
		"One picture.",
		many,
		many,
		// Twice, and so long that no foot which would ask for the entries before it comes near the screen.
		"No such file.\n\n".repeat(150),
	]);
	// As a hit of the search opens it: nothing between it and the newest is there.
	await p.open(address.replace("?", `/-/~c/1/~entry/${first}?`));
	assert.deepEqual(await shown(), [0]);
	assert.deepEqual(p.browser.errors, []);
});
