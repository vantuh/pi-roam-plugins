// The row under the message box of a wide composer, in a browser: tok/s, the cache rate and the context stand at the
// middle of the field and nothing moves them. And just above a phone's width, where the names still have to give way.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, type OpenedPage } from "@earendil-works/pi-roam/v1/testing";
import { LONG_BRANCH, LONG_MODEL, rowWorld } from "./row.ts";

const world = await rowWorld();
after(() => world.remove());

let p: OpenedPage;
afterEach(() => p?.close(context));

const PIECES = {
	field: "[data-composer-field]",
	model: "[data-composer-footer] > div:has([data-providers-picker])",
	branch: "[data-vantuh-branch]",
	speed: "[data-vantuh-speed]",
	cache: '[data-figure="cache"]',
	context: '[data-composer-footer] [data-figure="context"]',
	location: "[data-sessions-location]",
	limits: "[data-vantuh-limits]",
};
type Box = { left: number; right: number; middle: number };
type Row = Record<Exclude<keyof typeof PIECES, "speed" | "limits">, Box> & { speed?: Box; limits?: Box };

const row = () =>
	p.browser.evaluate<Row>(`Object.fromEntries(Object.entries(${JSON.stringify(PIECES)}).flatMap(([name, selector]) => {
		const box = document.querySelector(selector)?.getBoundingClientRect();
		return box ? [[name, { left: box.left, right: box.right, middle: (box.top + box.bottom) / 2 }]] : [];
	}))`);

/** Makes the window so wide that the field is `width`. */
async function field(width: number): Promise<void> {
	await p.browser.size({ ...DESKTOP, width: 1600 });
	const { left, right } = (await row()).field;
	await p.browser.size({ ...DESKTOP, width: 1600 + width - Math.round(right - left) });
	const now = (await row()).field;
	assert.equal(Math.round(now.right - now.left), width);
}

/** Writes `text` in the element at `selector`. */
const write = (selector: string, text: string) =>
	p.browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent = "${text}"`);

/** A stand-in for a piece that needs a real provider: `text` with `mark`, as its plugin puts it into the row. */
const add = (mark: string, text: string) =>
	p.browser.evaluate(`(() => {
		const piece = document.createElement("span");
		piece.setAttribute("${mark}", "");
		piece.style.cssText = "font: var(--semantic-typography-ui-tertiary); white-space: nowrap";
		piece.textContent = "${text}";
		document.querySelector("[data-composer-footer]").prepend(piece);
	})()`);

/** All pieces stand on one line, one after another, inside the field's edges. */
function oneLine({ field, ...pieces }: Row): void {
	const said = JSON.stringify({ field, ...pieces });
	let at = field.left;
	for (const name of ["model", "branch", "speed", "cache", "context", "location", "limits"] as const) {
		const piece = pieces[name];
		if (piece === undefined) continue;
		assert.ok(piece.left >= at && piece.right <= field.right, `${name}: ${said}`);
		assert.ok(Math.abs(piece.middle - pieces.cache.middle) <= 2, `${name}: ${said}`);
		at = piece.right;
	}
}

it("the middle stands at the field's centre, whatever else is in the row", { skip: BROWSER_SKIP }, async () => {
	p = await world.open({ ...DESKTOP, width: 1600 });
	await p.browser.settled(PIECES.branch);
	await write(`${PIECES.context} [data-figure-value]`, "84.2K/200K");
	await write(`${PIECES.cache} [data-figure-value]`, "CH 97%");
	for (const width of [1025, 1800]) {
		await field(width);
		const bare = await row();
		oneLine(bare);

		await write("[data-providers-name]", LONG_MODEL);
		await write(`${PIECES.branch} button > span`, LONG_BRANCH);
		await add("data-vantuh-limits", "7d 100% and its meter");
		await add("data-vantuh-speed", "142 tok/s");
		await write(`${PIECES.cache} [data-figure-value]`, "CH 100%");
		const full = await row();
		oneLine(full);
		assert.deepEqual([full.cache, full.context], [bare.cache, bare.context], "nothing pushes them");
		// The context's fill reaches 8px past its words.
		const middle = ((full.speed as Box).left + full.context.right - 8) / 2;
		assert.ok(Math.abs(middle - (full.field.left + full.field.right) / 2) < 8, JSON.stringify(full));

		// As Pi puts a refused change of the folder there: a second line.
		await p.browser.evaluate(`document.querySelector("${PIECES.limits}").remove();
			document.querySelector("${PIECES.location}").insertAdjacentHTML("afterend",
			'<p data-error-line="">This folder is not there any more.</p>')`);
		oneLine(await row());

		await write("[data-providers-name]", "faux-thinking");
		await write(`${PIECES.branch} button > span`, "main");
		await write(`${PIECES.cache} [data-figure-value]`, "CH 97%");
		await p.browser.evaluate(
			`document.querySelectorAll("[data-vantuh-speed], [data-error-line]").forEach((each) => each.remove())`,
		);
	}

	const popover = '[data-figure-detail="cache"][data-open]';
	await p.browser.click(PIECES.cache);
	await p.browser.settled(popover);
	const { x, width } = await p.browser.box(popover);
	const { left, right } = (await row()).cache;
	assert.ok(Math.abs(x + width / 2 - (left + right) / 2) < 2, "its popover is over it");
	assert.deepEqual(p.browser.errors, []);
});

it("just above a phone's width long names keep one line", { skip: BROWSER_SKIP }, async () => {
	p = await world.open({ ...DESKTOP, width: 1600 });
	await p.browser.settled(PIECES.branch);
	await field(650);
	await write("[data-providers-name]", LONG_MODEL);
	await write(`${PIECES.branch} button > span`, LONG_BRANCH);
	await add("data-vantuh-speed", "142 tok/s");
	oneLine(await row());
});
