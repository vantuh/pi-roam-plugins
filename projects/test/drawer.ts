// The sidebar of a phone, for the browser tests of every plugin that has something in it.

import type { Browser } from "@earendil-works/pi-roam/v1/testing";

/**
 * Opens the drawer, and waits until it stands still. What is measured or pressed in it while it slides is not where it
 * was a moment ago, and `settled` on a row doesn't see it: it is the whole drawer that moves.
 */
export async function openDrawer(browser: Browser): Promise<void> {
	await browser.click("[data-coding-rail-open]");
	await browser.wait(`(() => {
		const drawer = document.querySelector("[data-coding-drawer]");
		return drawer.getBoundingClientRect().x === 0 && drawer.getAnimations().length === 0;
	})()`);
}
