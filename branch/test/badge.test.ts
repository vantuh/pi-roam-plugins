// The badge in a browser: it shows a branch that was switched in a terminal meanwhile.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, type OpenedPage } from "@earendil-works/pi-roam/v1/testing";
import { rowWorld } from "../../footer/test/row.ts";

const world = await rowWorld();
after(() => world.remove());

const BADGE = "[data-vantuh-branch]";
let p: OpenedPage;
afterEach(() => p?.close(context));

const says = (branch: string) => p.browser.wait(`document.querySelector("${BADGE}")?.textContent === "${branch}"`);

it(
	"shows a branch switched in a terminal once the page is back in front or its menu opens",
	{ skip: BROWSER_SKIP },
	async () => {
		world.git("checkout", "-qB", "main");
		p = await world.open(DESKTOP);
		await says("main");
		world.git("checkout", "-qB", "other");
		await p.browser.evaluate(`window.dispatchEvent(new Event("focus"))`);
		await says("other");
		world.git("checkout", "-qB", "third");
		await p.browser.click(`${BADGE} button`);
		await says("third");
		assert.equal(await p.browser.evaluate(`document.querySelector("[data-vantuh-branch-popup]") !== null`), true);
	},
);
