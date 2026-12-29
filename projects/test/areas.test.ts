// The areas switch and the dashboard's cards in a browser: a press opens the session last seen in the area, and the area
// itself once that session was archived elsewhere (nobody reaches an archived one: its page says "Not available").
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	type TestThings,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { ProjectsApp } from "../plugin.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let p: OpenedPage;
let things: TestThings;
let work: WorkspaceId;
let personal: WorkspaceId;
let session: WorkspaceId;

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
		things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		const make = (kind: KindName, name: string, workspace: WorkspaceId, input: Record<string, string>) =>
			things.makeWorkspace({ kind, name, workspace, input, by }, context);
		const area = (name: string) => make(Project.name, name, things.pi, { folder: p.server.home });
		work = await area("work");
		personal = await area("personal");
		session = await make(SessionWorkspace.name, "Fix login", personal, {});
	});
	afterEach(() => p?.close(context));
}

const item = (area: WorkspaceId) => `[data-vantuh-area="${area}"]`;
const at = (workspace: WorkspaceId) => `location.pathname.endsWith("/${workspace}")`;
/** Waits until the rail draws from `root`. */
const railOf = (root: WorkspaceId) =>
	p.browser.wait(`document.querySelector('[data-coding-places]')?.dataset.codingPlaces === "${root}"`);
const pageText = () => p.browser.text("body");

/** Looks at the session (the area's last from now on), then leaves for the other area. */
async function seeSessionThenWork(): Promise<void> {
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await p.browser.settled(item(personal));
	await p.browser.click(item(work));
	await p.browser.wait(at(work));
}

it("opens the area's last session, and the area once that session was archived", { skip: BROWSER_SKIP }, async () => {
	await seeSessionThenWork();
	await p.browser.click(item(personal));
	await p.browser.wait(at(session));

	await p.browser.click(item(work));
	await p.browser.wait(at(work));
	await things.setArchived({ workspace: session, parent: personal, archived: true }, context);
	// A fresh start, as the other device's: only the kept memory still names the session.
	await p.browser.reload();
	await p.browser.settled(item(personal));
	await p.browser.click(item(personal));
	await p.browser.wait(`!${at(work)}`);
	await p.browser.wait(`${at(personal)} || document.body.innerText.includes("Not available")`);
	assert.doesNotMatch(await pageText(), /Not available/);
});

it(
	"shows the whole tree under All whatever session opens, and only the picked area",
	{ skip: BROWSER_SKIP },
	async () => {
		await p.open(`/at/w/${work}?app=${CodingApp}`);
		await railOf(things.pi);
		// An area opens with the coding app, as earlier versions of this plugin asked for: All is still the whole tree.
		await things.setOpensWith({ workspace: personal, opensWith: { kind: "app", app: CodingApp } }, context);
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await railOf(things.pi);

		await p.browser.click(item(work));
		await p.browser.wait(at(work));
		await railOf(work);
		await p.browser.click(item("all" as WorkspaceId));
		await railOf(things.pi);
		assert.ok(await p.browser.evaluate(at(work)), "All leaves the page where it is");
	},
);

it("follows the page into another area", { skip: BROWSER_SKIP }, async () => {
	await seeSessionThenWork();
	await railOf(work);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await railOf(personal);
});

it("links a dashboard card to the area once its last session was archived", { skip: BROWSER_SKIP }, async () => {
	await seeSessionThenWork();
	await things.setArchived({ workspace: session, parent: personal, archived: true }, context);
	await p.open(`/at/w/${things.pi}?app=${ProjectsApp}`);
	const card = `[data-vantuh-area-card="${personal}"]`;
	await p.browser.settled(card);
	await p.browser.click(card);
	await p.browser.wait(`${at(personal)} || document.body.innerText.includes("Not available")`);
	assert.doesNotMatch(await pageText(), /Not available/);
});
