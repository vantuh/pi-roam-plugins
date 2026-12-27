// The toast in a browser: a session that stops working says "Finished", one whose run failed says so instead.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Attention,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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

/** Shows the session's row as its plugin would: working, failed or at rest. */
async function facts(attention: Attention): Promise<void> {
	const things = await p.server.host.get(Things, {}, context);
	const run = attention === "failed" ? "failed" : attention === "working" ? "busy" : "idle";
	const summary = {
		run,
		busy: attention === "working" ? 1 : 0,
		answeredAt: 0 as EpochMs,
		main: "1" as ConversationKey,
	};
	await setRowFacts(
		things,
		SessionWorkspace,
		{ row: session, touchedAt: Date.now() as EpochMs, attention, summary },
		context,
	);
}

const TOAST = "[data-vantuh-finished]";

/** Works, ends as `attention` says, and answers the toast's words and whether it is marked failed. */
async function endsAs(attention: Attention): Promise<{ text: string; failed: boolean }> {
	await facts("working");
	// The page has the working row before it leaves: the first answer alone is no finished run.
	await new Promise((resolve) => setTimeout(resolve, 1000));
	await facts(attention);
	await p.browser.wait(`document.querySelector('${TOAST}') !== null`);
	return {
		text: await p.browser.text(TOAST),
		failed: await p.browser.evaluate(`document.querySelector('[data-vantuh-finished-failed]') !== null`),
	};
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
	const { text, failed } = await endsAs("none");
	assert.match(text, /Fix login\s*Finished/);
	assert.equal(failed, false);
});

it("says a run that failed stopped with an error", { skip: BROWSER_SKIP }, async () => {
	const { text, failed } = await endsAs("failed");
	assert.match(text, /Fix login\s*Stopped with an error/);
	assert.equal(failed, true);
});
