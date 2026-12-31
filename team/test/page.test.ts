// A person's side in a browser: the question in the coordinator's chat merges on a press, the team's view shows it, and a
// chat shows what was said, never the plugin's notes to the model.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
} from "@earendil-works/pi-roam/v1/testing";
import type { MemoryOp } from "../contract.ts";
import { commit, git, PLUGINS, World } from "./world.ts";

let p: OpenedPage;
let w: World;
if (!BROWSER_SKIP)
	afterEach(async () => {
		await p?.close(context);
		await w?.close();
	});

/** A picture to look at, when `TEAM_PICTURES` names a folder. */
async function picture(name: string): Promise<void> {
	const folder = process.env.TEAM_PICTURES;
	if (folder !== undefined) await p.browser.screenshot(`${folder}/${name}.png`);
}

it("merges on a press in the chat, and shows the team", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: PLUGINS, as: owner, viewport: DESKTOP }, context);
	w = await new World().open({}, { checks: ["test -f README.md"] }, p);
	const row = await w.started("Say what the site is");
	commit(row.worktree, "README.md", "# Site\n");
	await w.submit(row.session, "docs: say what the site is");
	await w.task("asked", ({ request }) => request !== "");

	await p.open(`/at/w/${row.session}?app=${CodingApp}`);
	await p.browser.settled("[data-team-question] button");
	assert.match(await p.browser.text("[data-team-question]"), /It works now\.[\s\S]*Checks passed/);
	await picture("question");
	// The commands are in a fold of their own.
	const command = `document.querySelector("[data-team-checks] pre").checkVisibility()`;
	assert.equal(await p.browser.evaluate(command), false);
	await p.browser.click("[data-team-checks] summary");
	assert.equal(await p.browser.evaluate(command), true);
	assert.equal(await p.browser.text("[data-team-checks] pre"), "test -f README.md");
	await p.browser.click("[data-team-question] button");
	await w.task("landed", ({ state }) => state === "landed");
	assert.equal(git(w.repo, "log", "-1", "--format=%s"), "docs: say what the site is");
	await answered("yes", /^✓ Merge · .+, \d+:\d\d/);
	await picture("merged");

	const next = await w.started("Say it better");
	commit(next.worktree, "README.md", "# The site\n");
	await w.submit(next.session, "docs: say it better");
	await w.task("asked", ({ request }) => request !== "", "Say it better");
	await p.open(`/at/w/${next.session}?app=${CodingApp}`);
	await p.browser.settled("[data-team-question] button");
	// An answer that is refused says so, and can be given again.
	await p.browser.type("[data-team-question] textarea", "x".repeat(4_001));
	await p.browser.click("[data-team-question] button:last-of-type");
	await p.browser.settled("[data-team-question] [data-error-line]");
	await picture("not-sent");
	await p.browser.evaluate(`document.querySelector("[data-team-question] textarea").select()`);
	await p.browser.call("Input.insertText", { text: "Shorter, please." });
	await p.browser.click("[data-team-question] button:last-of-type");
	await answered("no", /^Not yet · .+, \d+:\d\d/);
	assert.match(await p.browser.text("[data-team-question]"), /Shorter, please\.$/);
	await picture("not-yet");

	const ops = [{ op: "add" as const, slug: "tabs", kind: "decision" as const, line: "Tabs, not spaces", body: "So." }];
	await w.as(w.main, (ref, ctx) => ref.remember!({ ops }, ctx));
	await w.started("Another one");
	const link = `a[href*="${w.team}"]`;
	await p.browser.settled(link);
	await p.browser.click(link);
	await p.browser.settled("[data-team-screen]");
	await picture("team");
	assert.match(
		await p.browser.text("[data-team-screen]"),
		/Another one[\s\S]*Say what the site is[\s\S]*Tabs, not spaces/,
	);
});

/** The answer on the card: `line` with who and when, and Pi Roam's own line about it gone. */
async function answered(given: "yes" | "no", line: RegExp): Promise<void> {
	await p.browser.settled(`[data-team-given="${given}"] [data-team-given-by]`);
	assert.match(await p.browser.text("[data-team-given]"), line);
	const twice = `document.querySelector("[data-request-settled]").checkVisibility()`;
	assert.equal(await p.browser.evaluate(twice), false);
}

/** The chat's rows as they show: each one's words and height, but the top edge's. */
function rows(): Promise<{ text: string; height: number }[]> {
	return p.browser.evaluate(
		`[...document.querySelectorAll('[data-row-key]:not([data-row-key="edge"])')].map((row) => ` +
			"({ text: row.textContent, height: row.getBoundingClientRect().height }))",
	);
}

/** Writes `text` in the open chat, as a person does, and waits for the answer `answer`. */
async function say(text: string, answer: string): Promise<void> {
	await p.browser.type("[data-composer-field] [contenteditable]", text);
	await p.browser.enter();
	await p.browser.wait(`document.querySelector("[data-transcript-scroller]").textContent.includes("${answer}")`);
}

it("shows nothing of the notes to the model in Main's chat", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: PLUGINS, as: owner, viewport: DESKTOP }, context);
	w = await new World().open({ main: ["First answer.", "Second answer."] }, {}, p);
	/** What shows is what was said; `notes` rows more are there and take no room. */
	const onlySaid = async (said: RegExp[], notes: number) => {
		const all = await rows();
		const shown = all.filter(({ height }) => height > 0);
		assert.equal(shown.length, said.length, JSON.stringify(all));
		for (const [at, words] of said.entries()) assert.match(shown[at]!.text, words);
		assert.deepEqual(
			all.filter(({ height }) => height === 0),
			Array.from({ length: notes }, () => ({ text: "", height: 0 })),
		);
	};
	await p.open(`/at/w/${w.main}?app=${CodingApp}`);
	await say("Tell me about the team", "First answer.");
	await picture("first-message");
	await onlySaid([/Tell me about the team/, /First answer\./], 1);

	const ops = [{ op: "add" as const, slug: "tabs", kind: "decision" as const, line: "Tabs, not spaces", body: "So." }];
	await w.as(w.main, (ref, ctx) => ref.remember!({ ops }, ctx));
	await say("And now?", "Second answer.");
	const said = [/Tell me about the team/, /First answer\./, /And now\?/, /Second answer\./];
	await onlySaid(said, 2);
	await p.browser.reload();
	await p.browser.wait(`document.querySelector("[data-transcript-scroller]")?.textContent.includes("Second answer.")`);
	await picture("reloaded");
	await onlySaid(said, 2);
});

const LIMITED = { skip: BROWSER_SKIP, timeout: 90_000 };
const LONG_TEXT = `He reads the page **on a phone** too.

- [the docs](https://example.com/docs)
- \`${"a".repeat(200)}\`

\`\`\`sh
npm test -- ${"--only-this-one ".repeat(20)}
\`\`\`

<img src="x" onerror="window.ran = true"> ![a picture](https://example.com/picture.png) [run](javascript:alert(1))`;

const memory = (slug: string) => `[data-team-memory="${slug}"]`;
const line = (slug: string) => `${memory(slug)} > button`;
const acts = (slug: string) => `${memory(slug)} > div > div:last-child > button`;
const ALL = "[data-team-screen] section:has(li[data-team-memory]) > div > button";

const remember = (...ops: MemoryOp[]) => w.as(w.main, (ref, ctx) => ref.remember!({ ops }, ctx));
const shows = (selector: string, text: string) =>
	p.browser.wait(`document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`);
const is = (expression: string) => p.browser.evaluate<boolean>(expression);
/** The words on the button `selector` and those that it copies. */
async function copies(selector: string): Promise<string> {
	await p.browser.evaluate(`navigator.clipboard.writeText("")`);
	const label = await p.browser.text(selector);
	await p.browser.click(selector);
	await shows(selector, "Copied");
	await shows(selector, label);
	return p.browser.evaluate(`navigator.clipboard.readText()`);
}

/** The Team page on a phone with two memories, for `as`. */
async function memories(as: "owner" | "guest"): Promise<void> {
	p = await openPage(
		{
			plugins: PLUGINS,
			viewport: PHONE,
			as: async (server) => {
				const me = await owner(server, context);
				w = await new World().open({}, {}, { server, as: me });
				return as === "owner" ? me : person(server, { name: "Guest", in: [w.project], role: "viewer" }, context);
			},
		},
		context,
	);
	// To look at what a button put there; a person's page needs none of it.
	await p.browser.call("Browser.grantPermissions", {
		permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
		browserContextId: p.browser.context,
	});
	await remember(
		{ op: "add", slug: "phone", kind: "fact", line: "Check the phone too", body: LONG_TEXT },
		{ op: "add", slug: "tabs", kind: "decision", line: "Tabs, not spaces", body: "The formatter does it." },
	);
	await p.open(`/at/w/${w.project}/t/${w.team}`);
	await p.browser.settled(line("tabs"));
}

it("unfolds a memory, copies one or all, and follows what Main changes", LIMITED, async () => {
	await memories("owner");
	const said = () => p.browser.text(memory("phone"));
	assert.doesNotMatch(await said(), /reads the page|Forget/);
	assert.equal(await is(`document.querySelector('${line("phone")}').getBoundingClientRect().height >= 44`), true);
	await p.browser.click(line("phone"));
	await shows(memory("phone"), "He reads the page on a phone too.");
	assert.match(await said(), /Changed .+\d{4}/);
	const inside = (selector: string) => `document.querySelector('${memory("phone")} ${selector}')`;
	assert.equal(await is(`${inside('a[href="https://example.com/docs"]')} !== null`), true);
	// Raw HTML is text, a picture is a link, an address that runs is none.
	assert.equal(await is(`${inside("img")} === null && ${inside('a[href^="javascript"]')} === null`), true);
	assert.equal(await is("window.ran === undefined"), true);
	const wide = `[...document.querySelectorAll('[data-team-screen], ${memory("phone")}, ${memory("phone")} *')]
		.filter((each) => each.scrollWidth > each.clientWidth + 1 && getComputedStyle(each).display !== "inline")
		.map((each) => each.outerHTML.slice(0, 80))`;
	assert.deepEqual(await p.browser.evaluate(wide), []);
	await picture("memory-phone");

	// By the keyboard, and beside the one that is open.
	await p.browser.evaluate(`document.querySelector('${line("tabs")}').focus()`);
	await p.browser.enter();
	await shows(memory("tabs"), "The formatter does it.");
	assert.equal(
		await p.browser.evaluate(`document.querySelectorAll('[data-team-memory] > [aria-expanded="true"]').length === 2`),
		true,
	);

	const one = await copies(acts("tabs"));
	assert.match(one, /^## tabs \[decision\]: Tabs, not spaces \(updated [\d-]{10}\)\n\nThe formatter does it\.\n$/);
	const all = await copies(ALL);
	assert.ok(all.startsWith("## phone [fact]: Check the phone too") && all.includes(LONG_TEXT));
	assert.ok(all.endsWith(`\n\n${one}`));

	await remember({ op: "update", slug: "tabs", body: "Biome does it." });
	await shows(memory("tabs"), "Biome does it.");
	await p.browser.click(line("tabs"));
	await p.browser.wait(`document.querySelector('${memory("tabs")}').children.length === 1`);
	await remember({ op: "delete", slug: "tabs" });
	await p.browser.wait(`document.querySelector('${memory("tabs")}') === null`);

	await p.browser.click(`${acts("phone")}:last-of-type`);
	await p.browser.settled("[data-things-confirm-popover] button:last-of-type");
	await picture("memory-forget");
	await p.browser.click("[data-things-confirm-popover] button:last-of-type");
	await shows("[data-team-screen]", "Nothing yet.");
	assert.equal(await is(`document.querySelector('${ALL}') === null`), true);
});

/** Where the page, its column and the pane around it stand, and whether the page is longer than it shows. */
const PLACES = `(() => {
	const page = document.querySelector("[data-team-screen]");
	const pane = document.querySelector("[data-coding-hosted]").parentElement.getBoundingClientRect();
	const at = (element) => {
		const { left, right } = element.getBoundingClientRect();
		return [left - pane.left, pane.right - right];
	};
	return {
		page: at(page),
		around: at(document.querySelector("[data-coding-hosted-view]")),
		column: at(page.firstElementChild),
		bar: page.offsetWidth - page.clientWidth,
		longer: page.scrollHeight > page.clientHeight,
	};
})()`;
type Places = { page: number[]; around: number[]; column: number[]; bar: number; longer: boolean };

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone's width", { ...PHONE, phone: false }],
] as const)
	it(`scrolls as the whole pane, its column still in the middle, at a ${name}`, LIMITED, async () => {
		await memories("owner");
		// Room for the whole page, and a bar that takes some of it: the tests' browser hides its own.
		await p.browser.size({ ...viewport, height: 2400 });
		await p.browser.evaluate(`(() => {
			const bars = new CSSStyleSheet();
			bars.replaceSync("::-webkit-scrollbar { width: 15px }");
			document.adoptedStyleSheets.push(bars);
		})()`);
		const before = await p.browser.evaluate<Places>(PLACES);
		assert.equal(before.longer, false);
		assert.deepEqual(before.page, before.around);
		assert.equal(before.bar, 30, "room for the bar, on both sides");
		assert.equal(before.column[0], before.column[1]);
		await remember({ op: "update", slug: "phone", body: `The end.${"\n\nMore of it.".repeat(60)}` });
		await p.browser.click(line("phone"));
		await shows(memory("phone"), "The end.");
		assert.deepEqual(await p.browser.evaluate<Places>(PLACES), { ...before, longer: true });
		// The wheel, beside the column.
		const { x, y } = await p.browser.box("[data-team-screen]");
		await p.browser.call("Input.dispatchMouseEvent", {
			type: "mouseWheel",
			x: x + 4,
			y: y + 200,
			deltaX: 0,
			deltaY: 300,
		});
		await p.browser.wait(`document.querySelector("[data-team-screen]").scrollTop > 0`);
	});

it("lets someone who can only read see and copy the memory, not forget it", LIMITED, async () => {
	await memories("guest");
	await p.browser.click(line("tabs"));
	await shows(memory("tabs"), "The formatter does it.");
	assert.match(await copies(acts("tabs")), /The formatter does it\.\n$/);
	assert.match(await copies(ALL), /^## phone[\s\S]*## tabs/);
	assert.doesNotMatch(await p.browser.text("[data-team-screen]"), /Forget|Open Main/);
	await picture("memory-guest");
});
