// The sidebar's head in a browser, with the project's title of `../projects` below it: Search and New in one row, in the
// title's columns, each doing its own. Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";

const TITLE = "[data-vantuh-project]";

for (const viewport of [DESKTOP, PHONE])
	it(`puts Search and New into one row at ${viewport.width}px`, { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
		const repository = await repositoryOf(["theme", "projects"]);
		const p = await openPage({ plugins: [repository.root], as: owner, viewport }, context);
		try {
			const things = await thingsStore(p.server.host, context);
			const by = { kind: "person", person: p.as.person } as const;
			const input = { folder: p.server.home };
			const site = await things.makeWorkspace(
				{ kind: Project.name, name: "Site", workspace: things.pi, input, by },
				context,
			);
			const [search, add, more] = ["[data-command-menu-button]", "[data-coding-new]", "[data-coding-new-more]"];
			/** The project's page, and on a phone the drawer over it. */
			const rail = async () => {
				await p.open(`/at/w/${site}?app=${CodingApp}`);
				if (viewport.phone) await p.browser.click("[data-coding-rail-open]");
				await p.browser.settled(TITLE);
				// The drawer has slid in.
				await p.browser.wait("document.getAnimations().length === 0");
			};
			const focused = (selector: string) => p.browser.wait(`document.activeElement?.matches('${selector}')`);
			const box = async (selector: string) => {
				const { x, y, width, height } = await p.browser.box(selector);
				return { left: x, right: x + width, bottom: y + height, height, middle: [x + width / 2, y + height / 2] };
			};
			await rail();
			const [searches, adds, dots, title] = [await box(search), await box(add), await box(more), await box(TITLE)];
			assert.equal(new Set([searches, adds, dots].map(({ middle }) => middle[1])).size, 1, "one row");
			assert.deepEqual([searches.left, searches.right, adds.right], [title.left, adds.left, title.right]);
			// The ⋯ stands on Search, past its word.
			assert.ok(dots.right <= searches.right && dots.left >= (await box(`${search} > :last-child`)).right);
			assert.ok(adds.height >= (viewport.phone ? 40 : 30) && title.bottom > adds.bottom + title.height);
			// Its icons are in the columns of the title's.
			const across = async (selector: string) => (await box(selector)).middle[0];
			assert.equal(await across(`${search} svg`), await across(`${TITLE} > :first-child`));
			assert.equal(await across(`${add} svg`), await across(`${TITLE} svg:last-of-type`));

			// Each does its own.
			await p.browser.click(more);
			await p.browser.wait(`document.querySelector('[data-coding-new-menu]') !== null`);
			await p.browser.escape();
			await p.browser.wait(`document.querySelector('[data-coding-new-menu]') === null`);
			await p.browser.click(search);
			await focused("[data-command-menu] input");
			await p.browser.escape();
			await p.browser.wait(`document.querySelector('[data-command-menu]') === null`);
			await rail();
			await p.browser.click(add);
			await p.browser.wait(`document.querySelector('[data-coding-start]') !== null`);
			if (viewport.phone) return;

			// Tab goes as the eye does.
			await p.browser.evaluate(`document.querySelector('${search}').focus()`);
			for (const next of [more, add, TITLE]) {
				await p.browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", windowsVirtualKeyCode: 9 });
				await focused(next);
				await p.browser.wait(`getComputedStyle(document.querySelector('${next}')).opacity === "1"`);
				// New's ring is around its row.
				await p.browser.wait(
					`[document.activeElement, document.activeElement.parentElement].some((each) => getComputedStyle(each).outlineStyle !== "none")`,
				);
			}
		} finally {
			await p.close(context);
			await repository.remove();
		}
	});
