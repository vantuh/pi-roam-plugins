// Both looks in a browser, over made-up figures: what a card and the meter say, what opens and closes them, and that
// looking asks nobody.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { after, afterEach, before, it, mock } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { LimitsLook, type ProviderUsage } from "../contract.ts";
import { PiLogin } from "../own.ts";
import { fakeKiro } from "./fake-kiro.ts";

const repository = await repositoryOf(["limits"]);
after(() => repository.remove());
const RING = '[data-vantuh-limits-ring="anthropic"]';
const KIRO = '[data-vantuh-limits-ring="kiro"]';
const CARD = "[data-vantuh-limits-card]";
const SHEET = "[data-vantuh-limits-resets]";
const METER = "[data-vantuh-limits] button";
const HOUR = 3_600_000;

let p: OpenedPage;
let kiro: Awaited<ReturnType<typeof fakeKiro>>;
/** How far the server's clock is from the page's. */
let shift = 0;

before(async () => {
	kiro = await fakeKiro();
	const real = Date.now;
	mock.method(Date, "now", () => real() + shift);
});
afterEach(async () => {
	shift = 0;
	await p?.close(context);
	await kiro.fail(false);
});
after(async () => {
	mock.restoreAll();
	await kiro.remove();
});

const grant = { left: 1, total: 1, endsAt: Date.now() + 24 * HOUR, usable: true, reason: null };
const ANTHROPIC: ProviderUsage = {
	id: "anthropic",
	name: "Anthropic (Max 5x)",
	login: "made-up",
	buckets: [
		{ label: "5 hours", pct: 40, resetsAt: Date.now() + HOUR },
		{ label: "7 days", pct: 95, resetsAt: Date.now() + 50 * HOUR },
		{ label: "7 days Opus", pct: 99, resetsAt: Date.now() + 50 * HOUR },
	],
	resets: [
		{ id: "one", label: "First made-up reset", ...grant },
		{ id: "two", label: "Second made-up reset", ...grant },
	],
};

/** As a session's worker reports what it read. */
const report = (usage: ProviderUsage) =>
	p.server.host.root(async (ctx) => (await ctx.get(PiLogin, {})).report(usage, ctx), context, {
		principal: { kind: "worker", session: "01a2b717-d6ec-72b6-8209-9ab12960626b" as SessionId },
	});

async function open(viewport: typeof DESKTOP): Promise<void> {
	p = await openPage(
		{ plugins: [repository.root], as: owner, viewport, ownServer: "the figures are in the server's memory" },
		context,
	);
	await report(ANTHROPIC);
}

async function openRings(): Promise<void> {
	await open(DESKTOP);
	await p.open(`/?app=${CodingApp}`);
	await p.browser.settled(RING);
}

async function hover(selector: string): Promise<void> {
	const { x, y, width, height } = await p.browser.box(selector);
	await p.browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + width / 2, y: y + height / 2 });
	await p.browser.settled(CARD);
}

/** What stands in the rail's foot, as one sees it: from the left, or in the collapsed rail from above. */
const footSeen = () =>
	p.browser.evaluate<string>(`(() => {
		const foot = document.querySelector("[data-coding-rail-foot]");
		const side = getComputedStyle(foot).flexDirection === "column" ? "top" : "left";
		const at = (each) => each.getBoundingClientRect()[side];
		const names = {
			"[data-coding-pi-mark]": "mark",
			"[data-coding-rail-collapse]": "collapse",
			"[data-vantuh-limits-rings]": "rings",
			"[data-coding-inbox-entry]": "inbox",
			"[data-coding-things-switch]": "things",
			"[data-coding-pi-settings]": "settings",
		};
		return [...foot.children]
			.sort((a, b) => at(a) - at(b))
			.map((each) => Object.entries(names).find(([mark]) => each.matches(mark))?.[1])
			.join(" ");
	})()`);

it(
	"stands after Pi's mark, on a phone too, and above Inbox in the collapsed rail",
	{ skip: BROWSER_SKIP },
	async () => {
		await openRings();
		assert.equal(await footSeen(), "mark collapse rings inbox things settings");
		await p.browser.click("[data-coding-rail-collapse]");
		await p.browser.settled("[data-coding-sidebar][data-collapsed] [data-vantuh-limits-rings]");
		assert.equal(await footSeen(), "rings inbox settings collapse mark");
		await p.browser.size(PHONE);
		await p.browser.click("[data-coding-rail-open]");
		await p.browser.settled(RING);
		assert.equal(await footSeen(), "mark rings inbox things settings");
	},
);

it("opens the resets from the card's link", { skip: BROWSER_SKIP }, async () => {
	await openRings();
	await p.browser.click(RING);
	await p.browser.settled(CARD);
	assert.match(await p.browser.text(CARD), /5 hours[\s\S]*40%[\s\S]*Limit resets: 2/);
	await p.browser.click(`${CARD} button`);
	await p.browser.settled(SHEET);
	assert.match(await p.browser.text(SHEET), /First made-up reset[\s\S]*Second made-up reset/);
	await p.browser.wait(`document.querySelector('${CARD}') === null`);
});

it("asks nobody for a look at a card", { skip: BROWSER_SKIP }, async () => {
	await openRings();
	await p.browser.settled(KIRO);
	const runs = await kiro.runs();
	// Past the time in which a read is skipped anyway.
	shift = 45_000;
	await hover(RING);
	// This read comes after one of the hover's would have, and is answered from what is there.
	await p.browser.reload();
	await p.browser.settled(KIRO);
	assert.equal(await kiro.runs(), runs);
});

it("closes the card at Back", { skip: BROWSER_SKIP }, async () => {
	await openRings();
	await p.browser.evaluate(`history.pushState(history.state, "", location.href)`);
	await hover(RING);
	await p.browser.evaluate(`history.back()`);
	await p.browser.wait(`document.querySelector('${CARD}[data-open]') === null`);
});

it("tells the age of figures that could not be read again", { skip: BROWSER_SKIP }, async () => {
	shift = -10 * 60_000;
	await openRings();
	await p.browser.settled(KIRO);
	shift = 0;
	await kiro.fail(true);
	await p.browser.reload();
	await p.browser.settled(KIRO);
	await hover(KIRO);
	await p.browser.wait(`/last reading/.test(document.querySelector('${CARD}')?.textContent)`);
	assert.match(await p.browser.text(CARD), /12%[\s\S]*Updated 10m ago/);
});

it("shows the tightest limit in the composer's meter, and its reset from now", { skip: BROWSER_SKIP }, async () => {
	await open(DESKTOP);
	const things = await thingsStore(p.server.host, context);
	const by = { kind: "person", person: p.as.person } as const;
	const session = await things.makeWorkspace(
		{ kind: SessionWorkspace.name, name: "Fix login", workspace: things.pi, input: {}, by },
		context,
	);
	await p.server.host.root(
		async (ctx) =>
			(await ctx.get(MyPreferences, { key: LimitsLook.name })).set({ version: 1, value: "composer" }, ctx),
		context,
		{ principal: p.as },
	);
	// No answer here yet: the meter shows the provider last seen.
	await p.browser.evaluate(`localStorage.setItem("vantuh.limits.kept", '{"provider":"anthropic"}')`);
	await p.open(`/at/w/${session}?app=${CodingApp}`);
	await p.browser.wait(`/%/.test(document.querySelector('${METER}')?.textContent)`);
	const name = `document.querySelector('${METER}').getAttribute("aria-label")`;
	assert.match(await p.browser.evaluate(name), /95% used \(7 days, resets in 2d 2h\)/);
	assert.match(await p.browser.text(METER), /^7d.*95%$/);
});
