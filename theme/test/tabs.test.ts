// A session's tabs in a browser: at the very top of the page, alone and side by side, with the row's other controls level
// with them; under an app's title bar where Pi Roam puts them.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

it("puts the tabs at the top of the page", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const repository = await repositoryOf(["theme"]);
	const p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	try {
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const made = { kind: SessionWorkspace.name, name: "Talk", workspace: things.pi, input: {}, by };
		const session = `/at/w/${await things.makeWorkspace(made, context)}`;
		const tops = () =>
			p.browser.evaluate(
				`[...document.querySelectorAll("[data-pane-tab]")].map((tab) => tab.getBoundingClientRect().top)`,
			);
		const shown = (tabs: number) =>
			p.browser.wait(`document.querySelectorAll('[data-title-row="up"] [data-pane-tab]').length === ${tabs}`);

		await p.open(`${session}?app=${CodingApp}`);
		await shown(1);
		assert.deepEqual(await tops(), [0]);

		await p.open(`${session}/-/~side/pi.vcs.changes?app=${CodingApp}`);
		await shown(2);
		assert.deepEqual(await tops(), [0, 0]);
		const middles = await p.browser.evaluate(
			`["[data-pane-tab]", "[data-pane-group-menu]", "[data-account]"].map((each) => {
				const { top, bottom } = document.querySelector(each).getBoundingClientRect();
				return (top + bottom) / 2;
			})`,
		);
		assert.deepEqual(middles, [18, 18, 18]);

		// As an app's shell says how high its title bar is.
		await p.browser.evaluate(`document.documentElement.style.setProperty("--titlebar-area-height", "44px")`);
		assert.deepEqual(await tops(), [8, 8]);
	} finally {
		await p.close(context);
		await repository.remove();
	}
});
