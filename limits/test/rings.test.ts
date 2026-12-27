// The rings' card in a browser, over made-up figures: its link opens the resets' sheet.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { PiLogin } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const RING = '[data-vantuh-limits-ring="anthropic"]';
const CARD = "[data-vantuh-limits-card]";
const SHEET = "[data-vantuh-limits-resets]";

it("opens the resets from the card's link", { skip: BROWSER_SKIP }, async () => {
	// No sign-in of this machine's is read.
	process.env.PI_CODING_AGENT_DIR = "/nonexistent";
	const p = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
	try {
		const grant = { left: 1, total: 1, endsAt: Date.now() + 86_400_000, usable: true, reason: null };
		await p.server.host.root(
			async (ctx) =>
				(await ctx.get(PiLogin, {})).report(
					{
						id: "anthropic",
						name: "Anthropic (Max 5x)",
						login: "made-up",
						buckets: [{ label: "5 hours", session: true, pct: 40, resetsAt: Date.now() + 3_600_000 }],
						resets: [
							{ id: "one", label: "First made-up reset", ...grant },
							{ id: "two", label: "Second made-up reset", ...grant },
						],
					},
					ctx,
				),
			context,
			{ principal: { kind: "worker", session: "01a2b717-d6ec-72b6-8209-9ab12960626b" as SessionId } },
		);
		await p.open(`/?app=${CodingApp}`);
		await p.browser.settled(RING);
		await p.browser.click(RING);
		await p.browser.settled(CARD);
		assert.match(await p.browser.text(CARD), /5 hours[\s\S]*40%[\s\S]*Limit resets: 2/);
		await p.browser.click(`${CARD} button`);
		await p.browser.settled(SHEET);
		assert.match(await p.browser.text(SHEET), /First made-up reset[\s\S]*Second made-up reset/);
		await p.browser.wait(`document.querySelector('${CARD}') === null`);
	} finally {
		await p.close(context);
	}
});
