// The rail in a browser: sessions in the order they need the person, the line under each saying why, and rows that keep
// their places while the pointer is among them.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Attention,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	Question,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	agentAsks,
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "./repository.ts";

let repository: Awaited<ReturnType<typeof repositoryOf>>;
let p: OpenedPage;
let project: WorkspaceId;
const sessions = new Map<string, WorkspaceId>();

/** Shows a session's row as its plugin would. */
async function facts(name: string, attention: Attention, touchedAt = Date.now()): Promise<void> {
	const things = await p.server.host.get(Things, {}, context);
	const run = attention === "failed" ? "failed" : attention === "working" ? "busy" : "idle";
	const summary = {
		run,
		...(attention === "failed" ? { reason: "no_model" } : {}),
		busy: attention === "working" ? 2 : 0,
		answeredAt: 0 as EpochMs,
		main: "1" as ConversationKey,
	} as const;
	const row = sessions.get(name)!;
	await setRowFacts(things, SessionWorkspace, { row, touchedAt: touchedAt as EpochMs, attention, summary }, context);
}

const LEVEL = () => `document.querySelector('[data-coding-level="${project}"]')`;
const names = () =>
	p.browser.evaluate<string[]>(
		`[...${LEVEL()}.querySelectorAll('[data-coding-row-name]')].map((name) => name.textContent)`,
	);
const inOrder = (...wanted: string[]) =>
	p.browser.wait(
		`JSON.stringify([...(${LEVEL()}?.querySelectorAll('[data-coding-row-name]') ?? [])].map((name) => name.textContent)) === ${JSON.stringify(JSON.stringify(wanted))}`,
	);

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		repository = await repositoryOf(["attention", "projects", "theme"]);
		p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP, colorScheme: "dark" }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		project = await things.makeWorkspace(
			{
				kind: Project.name,
				name: "pi-roam-plugins",
				workspace: things.pi,
				input: { folder: p.server.home },
				by,
			},
			context,
		);
		const now = Date.now();
		for (const [index, name] of ["Asks", "Broke", "Works", "Rests"].entries()) {
			const input = { kind: SessionWorkspace.name, name, workspace: project, input: {}, by };
			sessions.set(name, await things.makeWorkspace(input, context));
			await facts(name, "none", now - (4 - index) * 60_000);
		}
		await p.open(`/at/w/${sessions.get("Rests")}?app=${CodingApp}`);
		await inOrder("Rests", "Works", "Broke", "Asks");
	});
	afterEach(async () => {
		await p?.close(context);
		await repository?.remove();
	});
}

it("orders sessions by need and says why under each", { skip: BROWSER_SKIP }, async () => {
	await facts("Works", "working", Date.now() - 180_000);
	await facts("Broke", "failed", Date.now() - 200_000);
	await agentAsks(
		p.server.host,
		sessionOf(sessions.get("Asks")!),
		Question,
		{ input: { question: "Open a card **full screen** or in a modal on a phone?" }, why: "" },
		context,
	);
	await inOrder("Asks", "Broke", "Works", "Rests");
	assert.match(
		await p.browser.text('[data-vantuh-why="asks"]'),
		/^Open a card full screen or in a modal on a phone\?$/,
	);
	assert.notEqual(await p.browser.text('[data-vantuh-why="failed"]'), "");

	// The line is part of its row: a press opens the session.
	await p.browser.click('[data-vantuh-why="asks"]');
	await p.browser.wait(`location.pathname.endsWith("/${sessions.get("Asks")}")`);
});

it("keeps to the area picked in the projects plugin's switch", { skip: BROWSER_SKIP }, async () => {
	await p.browser.click(`[data-vantuh-area="${project}"]`);
	await p.browser.wait(`document.querySelector('[data-coding-places]')?.dataset.codingPlaces === "${project}"`);
	await p.browser.wait(`document.querySelector('[data-vantuh-area="${project}"]').hasAttribute("data-pressed")`);
	await inOrder("Rests", "Works", "Broke", "Asks");
});

it("keeps the rows in place while the pointer is among them", { skip: BROWSER_SKIP }, async () => {
	const { x, y } = await p.browser.box(`[data-coding-row="${sessions.get("Rests")}"]`);
	await p.browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 5, y: y + 5 });
	await facts("Asks", "working");
	await p.browser.wait(
		`document.querySelector('[data-coding-row="${sessions.get("Asks")}"]').closest("li").querySelector('[data-session-mark="working"]') !== null`,
	);
	assert.deepEqual(await names(), ["Rests", "Works", "Broke", "Asks"]);
	await p.browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 400 });
	await inOrder("Asks", "Rests", "Works", "Broke");
});
