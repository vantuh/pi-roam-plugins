// The row under the message box on a phone, in a browser: one line inside the field, whatever the names in it are.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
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

const repository = await repositoryOf(["footer", "context", "branch", "limits", "speed", "theme"]);
const folder = realpathSync(mkdtempSync(join(tmpdir(), "footer-")));
const git = (...args: string[]) => execFileSync("git", ["-C", folder, ...args]);
git("init", "-qb", "main");
git("-c", "user.name=Test", "-c", "user.email=test@localhost", "commit", "-qm", "First", "--allow-empty");
after(async () => {
	rmSync(folder, { recursive: true, force: true });
	await repository.remove();
});

const FIGURE = '[data-composer-footer] [data-figure="context"]';
const POPOVER = '[data-figure-detail="context"][data-open]';
const LONG_BRANCH = "team/one-line-under-the-message-box-on-a-phone";
const LONG_MODEL = "Some Very Long Model Name 5.6 With Extended Thinking";

let p: OpenedPage;
afterEach(() => p?.close(context));

async function openSession(): Promise<void> {
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const provider = await testModelProvider(
		p.server,
		{ workspace: things.pi, by: { ...by, name: p.as.name } },
		context,
	);
	const project = await things.makeWorkspace(
		{ kind: Project.name, name: "Shop", workspace: things.pi, input: { folder }, by },
		context,
	);
	const model = { provider, model: ids.model("faux-thinking"), thinking: "high" } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Phone", workspace: project, input: { model }, by },
		context,
	);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
}

/** Shows the page as in `language`, on `branch`: its number words are the browser's, and it asks for the branch as it opens. */
async function show(language: string, branch: string): Promise<void> {
	git("checkout", "-qB", branch);
	await p.browser.call("Emulation.setLocaleOverride", { locale: language });
	await p.browser.reload();
	await p.browser.wait(`document.querySelector("[data-vantuh-branch]")?.textContent === "${branch}"`);
	await p.browser.settled(FIGURE);
}

type Box = { left: number; right: number; middle: number; width: number; height: number; cut: boolean };

/** The field and the row's pieces in their order; an icon by what is drawn of it. */
const boxes = () =>
	p.browser.evaluate<Box[]>(`[
		"[data-composer-field]",
		"[data-composer-more] path",
		"[data-providers-name]",
		"[data-providers-thinking] > *",
		"[data-vantuh-branch] button > span",
		'${FIGURE}',
		"[data-sessions-location] path",
	].map((selector) => {
		const piece = document.querySelector(selector);
		const { left, right, top, bottom, width, height } = piece.getBoundingClientRect();
		return { left, right, middle: (top + bottom) / 2, width, height, cut: piece.scrollWidth > piece.clientWidth };
	})`);

/** All pieces stand on one line, one after another, inside the field's edges; what is cut of the names. */
async function oneLine(): Promise<string[]> {
	const [field, ...pieces] = (await boxes()) as [Box, ...Box[]];
	const said = JSON.stringify([field, ...pieces]);
	let at = field.left - 0.5;
	for (const { left, right, middle, width } of pieces) {
		assert.ok(width > 0 && left >= at && right <= field.right + 0.5, said);
		assert.ok(Math.abs(middle - (pieces[0] as Box).middle) < 3, said);
		at = right;
	}
	const [, model, thinking, branch, figure] = pieces as [Box, Box, Box, Box, Box];
	assert.equal(figure.width, 56, "the meter keeps its length");
	assert.ok(figure.height >= 24, said);
	return Object.entries({ model, thinking, branch }).flatMap(([name, piece]) => (piece.cut ? [name] : []));
}

it("a phone's row is one line inside the field, whatever its names are", { skip: BROWSER_SKIP }, async () => {
	await openSession();
	for (const language of ["uk", "en"])
		for (const branch of ["main", LONG_BRANCH]) {
			await show(language, branch);
			const cut = branch === "main" ? [] : ["branch"];
			for (const width of [390, 360]) {
				await p.browser.size({ ...PHONE, width });
				assert.deepEqual(await oneLine(), cut, "the branch's name gives way first");
			}
			await p.browser.evaluate(`document.querySelector("[data-providers-name]").textContent = "${LONG_MODEL}"`);
			for (const width of [360, 390]) {
				await p.browser.size({ ...PHONE, width });
				assert.deepEqual(await oneLine(), ["model", "branch"].slice(0, branch === "main" ? 1 : 2));
			}
		}

	// As Pi puts a refused change of the folder there: after the icon.
	await p.browser.evaluate(`(() => {
		const line = document.createElement("p");
		line.dataset.errorLine = "";
		line.textContent = "This folder is not there any more. Choose another one, or make it again on that machine.";
		document.querySelector("[data-sessions-location]").after(line);
	})()`);
	assert.deepEqual(await oneLine(), ["model", "branch"]);
	const [field, line, figure] = [
		await p.browser.box("[data-composer-field]"),
		await p.browser.box("[data-composer-footer] [data-error-line]"),
		await p.browser.box(FIGURE),
	];
	assert.ok(line.y >= figure.y + figure.height && line.width >= field.width, JSON.stringify([field, line, figure]));

	await p.browser.click(FIGURE);
	await p.browser.settled(POPOVER);
	assert.match(await p.browser.text(POPOVER), /128/, "the numbers are in the popover");
	assert.deepEqual(p.browser.errors, []);
});
