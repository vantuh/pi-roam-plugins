// The rail in a browser: a new session's first answer is unread, one that had answered before stays as it was.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type EpochMs, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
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

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let p: OpenedPage;
let things: TestThings;

const make = (name: string) =>
	things.makeWorkspace(
		{
			kind: SessionWorkspace.name,
			name,
			workspace: things.pi,
			input: {},
			by: { kind: "person", person: p.as.person },
		},
		context,
	);

/** Shows a session's row as its plugin would, its newest answer at `answeredAt` (0: none yet). */
async function facts(row: WorkspaceId, run: "busy" | "idle", answeredAt: number): Promise<void> {
	const summary = {
		run,
		busy: run === "busy" ? 1 : 0,
		answeredAt: answeredAt as EpochMs,
		main: "1" as ConversationKey,
	};
	const attention = run === "busy" ? "working" : "none";
	const touchedAt = Date.now() as EpochMs;
	await setRowFacts(
		await p.server.host.get(Things, {}, context),
		SessionWorkspace,
		{ row, touchedAt, attention, summary },
		context,
	);
}

const mark = (session: WorkspaceId, status: string) =>
	`document.querySelector('[data-coding-row="${session}"]')?.closest("li").querySelector('[data-session-mark="${status}"]') != null`;

if (!BROWSER_SKIP) {
	beforeEach(async () => {
		p = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
		things = await thingsStore(p.server.host, context);
	});
	afterEach(() => p?.close(context));
}

it("shows a new session's first answer as unread, an older one's as before", { skip: BROWSER_SKIP }, async () => {
	const old = await make("Answered long ago");
	await facts(old, "idle", 1000);
	const open = await make("The one I am in");
	await p.open(`/at/w/${open}?app=${CodingApp}`);
	await p.browser.wait(`document.querySelector('[data-coding-row="${old}"]') !== null`);

	const fresh = await make("Written to and left");
	await facts(fresh, "busy", 0);
	await p.browser.wait(mark(fresh, "working"));
	await facts(fresh, "idle", Date.now());
	await p.browser.wait(mark(fresh, "unread"));

	assert.equal(await p.browser.evaluate(mark(old, "unread")), false);
	assert.equal(await p.browser.evaluate(mark(open, "unread")), false);
});
