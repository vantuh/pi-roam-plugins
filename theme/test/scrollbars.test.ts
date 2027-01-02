// The page's scrollbars in a browser: thin and in the theme's colour, and the ones that Pi Roam hides stay hidden.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const CHAT = "[data-transcript-scroller]";
const COMPOSER = '[data-composer-field] [class*="scroll-area-module_viewport"]';

it("draws thin scrollbars, none where Pi Roam hides them", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const repository = await repositoryOf(["theme"]);
	const p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP, colorScheme: "dark" }, context);
	try {
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const made = { kind: SessionWorkspace.name, name: "Talk", workspace: things.pi, input: {}, by };
		await p.open(`/at/w/${await things.makeWorkspace(made, context)}?app=${CodingApp}`);
		await p.browser.settled(COMPOSER);
		const bar = (selector: string) =>
			p.browser.evaluate(`(() => {
				const { scrollbarWidth, scrollbarColor } = getComputedStyle(document.querySelector('${selector}'));
				return [scrollbarWidth, scrollbarColor];
			})()`);
		const surface2 = "rgb(88, 91, 112) rgba(0, 0, 0, 0)";
		assert.deepEqual(await bar(CHAT), ["thin", surface2]);
		assert.deepEqual(await bar(COMPOSER), ["none", surface2]);
	} finally {
		await p.close(context);
		await repository.remove();
	}
});
