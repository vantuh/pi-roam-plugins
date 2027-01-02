// The toast in a browser: a session that stops working says "Finished", one whose run failed says so instead.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type EpochMs, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let p: OpenedPage;
let session: WorkspaceId;

/** Shows the session's row as its plugin would: how its main conversation's run stands, and how many agents work. */
async function facts(run: SessionSummary["run"], busy = run === "busy" ? 1 : 0): Promise<void> {
	const things = await p.server.host.get(Things, {}, context);
	const summary = { run, busy, answeredAt: 0 as EpochMs, main: "1" as ConversationKey };
	const attention = run === "failed" ? "failed" : busy > 0 ? "working" : "none";
	await setRowFacts(
		things,
		SessionWorkspace,
		{ row: session, touchedAt: Date.now() as EpochMs, attention, summary },
		context,
	);
}

const TOAST = "[data-vantuh-finished]";
const SHOWN = `document.querySelector('${TOAST}') !== null`;
const FAILED = "document.querySelector('[data-vantuh-finished-failed]') !== null";

/** The session works, and the page knows it: a run whose start it never saw is none to tell of. */
async function works(): Promise<void> {
	await facts("busy");
	await setTimeout(1000);
}

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
		const things = await thingsStore(p.server.host, context);
		const by = { kind: "person", person: p.as.person } as const;
		session = await things.makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: {}, by },
			context,
		);
		await p.open("/");
	});
	afterEach(() => p?.close(context));
}

it("says a run that ended finished", { skip: BROWSER_SKIP }, async () => {
	await works();
	await facts("idle");
	await p.browser.wait(SHOWN);
	assert.match(await p.browser.text(TOAST), /Fix login\s*Finished/);
	assert.equal(await p.browser.evaluate(FAILED), false);
});

it("says a run that failed stopped with an error", { skip: BROWSER_SKIP }, async () => {
	await works();
	await facts("failed");
	await p.browser.wait(SHOWN);
	assert.match(await p.browser.text(TOAST), /Fix login\s*Stopped with an error/);
	assert.equal(await p.browser.evaluate(FAILED), true);
});

it("says nothing of a run that was stopped", { skip: BROWSER_SKIP }, async () => {
	await works();
	await facts("stopped");
	await setTimeout(5000);
	assert.equal(await p.browser.evaluate(SHOWN), false);
});

it("shows the second toast of a session as long as the first", { skip: BROWSER_SKIP }, async () => {
	await works();
	await facts("idle");
	await p.browser.wait(SHOWN);
	// It stays for eight seconds; the next one comes about four seconds later.
	await works();
	await facts("failed");
	await p.browser.wait(FAILED);
	await setTimeout(6000);
	assert.equal(await p.browser.evaluate(SHOWN), true);
});

it("chimes in one window of two", { skip: BROWSER_SKIP }, async () => {
	// The click opens the second window and gives both sound. Each chime is two notes.
	await p.browser.evaluate(`window.notes = 0;
		window.count = ({ AudioContext: { prototype } }) => {
			const make = prototype.createOscillator;
			prototype.createOscillator = function () { notes++; return make.call(this); };
		};
		count(window);
		const button = document.body.appendChild(document.createElement("button"));
		button.id = "open-second";
		button.style.cssText = "position: fixed; inset: 0; z-index: 9999";
		button.onclick = () => { window.second = open(location.href); button.remove(); }`);
	await p.browser.click("#open-second");
	await p.browser.wait("second.document.querySelector('main') !== null");
	await p.browser.evaluate("count(second)");
	await setTimeout(1000);
	await works();
	await facts("idle");
	await p.browser.wait(`${SHOWN} && second.document.querySelector('${TOAST}') !== null`);
	await setTimeout(1500);
	assert.equal(await p.browser.evaluate("notes"), 2);
});
