// A project's memory in a browser: its row in the sidebar, making it with + New, and its page. Runs only when asked:
// `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`. `MEMORY_PICTURES` names a folder for
// pictures.

import assert from "node:assert/strict";
import { after, afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { openDrawer } from "../../projects/test/drawer.ts";
import { repositoryOf } from "../../projects/test/repository.ts";
import { type MemoryId, MemoryKind, type NoteOp } from "../contract.ts";
import { Places } from "./world.ts";

const repository = await repositoryOf(["memory"]);
after(() => repository.remove());
const PLUGINS = [repository.root, TEST_MODEL_PROVIDER];

let p: OpenedPage;
let w: Places;
let project: WorkspaceId;
let memory: MemoryId;
let session: SessionId;
afterEach(() => p?.close(context));

/** The memory's row in the sidebar. */
const ROW = "[data-coding-thing]";

/** A picture to look at, when `MEMORY_PICTURES` names a folder. */
async function picture(name: string): Promise<void> {
	const folder = process.env.MEMORY_PICTURES;
	if (folder !== undefined) await p.browser.screenshot(`${folder}/${name}.png`);
}

const LIMITED = { skip: BROWSER_SKIP, timeout: 90_000 };
const LONG_TEXT = `He reads the page **on a phone** too.

- [the docs](https://example.com/docs)
- \`${"a".repeat(200)}\`

\`\`\`sh
npm test -- ${"--only-this-one ".repeat(20)}
\`\`\`

<img src="x" onerror="window.ran = true"> ![a picture](https://example.com/picture.png) [run](javascript:alert(1))`;

const note = (slug: string) => `[data-memory-note="${slug}"]`;
const line = (slug: string) => `${note(slug)} > button`;
const acts = (slug: string) => `${note(slug)} > div > div:last-child > button`;
const ALL = "[data-memory-screen]:has(li[data-memory-note]) > div > div > button";

const remember = (...ops: NoteOp[]) => w.remember(session, memory, ...ops);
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

/** A project's memory on a phone with two notes, for `as`. */
async function notes(as: "owner" | "guest"): Promise<void> {
	p = await openPage(
		{
			plugins: PLUGINS,
			viewport: PHONE,
			as: async (server) => {
				w = await Places.on(server);
				project = await w.project("Site");
				memory = await w.memory(project);
				session = await w.session(project, "Chat");
				return as === "owner" ? w.me : person(server, { name: "Guest", in: [project], role: "viewer" }, context);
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
	await p.open(`/at/w/${project}/t/${memory}`);
	await p.browser.settled(line("tabs"));
}

it("unfolds a note, copies one or all, forgets one, and follows what agents change", LIMITED, async () => {
	await notes("owner");
	const said = () => p.browser.text(note("phone"));
	assert.doesNotMatch(await said(), /reads the page|Forget/);
	assert.equal(await is(`document.querySelector('${line("phone")}').getBoundingClientRect().height >= 44`), true);
	await p.browser.click(line("phone"));
	await shows(note("phone"), "He reads the page on a phone too.");
	assert.match(await said(), /Changed .+\d{4}/);
	const inside = (selector: string) => `document.querySelector('${note("phone")} ${selector}')`;
	assert.equal(await is(`${inside('a[href="https://example.com/docs"]')} !== null`), true);
	// Raw HTML is text, a picture is a link, an address that runs is none.
	assert.equal(await is(`${inside("img")} === null && ${inside('a[href^="javascript"]')} === null`), true);
	assert.equal(await is("window.ran === undefined"), true);
	const wide = `[...document.querySelectorAll('[data-memory-screen], ${note("phone")}, ${note("phone")} *')]
		.filter((each) => each.scrollWidth > each.clientWidth + 1 && getComputedStyle(each).display !== "inline")
		.map((each) => each.outerHTML.slice(0, 80))`;
	assert.deepEqual(await p.browser.evaluate(wide), []);
	await picture("phone");

	// By the keyboard, and beside the one that is open.
	await p.browser.evaluate(`document.querySelector('${line("tabs")}').focus()`);
	await p.browser.enter();
	await shows(note("tabs"), "The formatter does it.");
	assert.equal(
		await p.browser.evaluate(`document.querySelectorAll('[data-memory-note] > [aria-expanded="true"]').length === 2`),
		true,
	);

	const one = await copies(acts("tabs"));
	assert.match(one, /^## tabs \[decision\]: Tabs, not spaces \(updated [\d-]{10}\)\n\nThe formatter does it\.\n$/);
	const all = await copies(ALL);
	assert.ok(all.startsWith("## phone [fact]: Check the phone too") && all.includes(LONG_TEXT));
	assert.ok(all.endsWith(`\n\n${one}`));

	await remember({ op: "update", slug: "tabs", body: "Biome does it." });
	await shows(note("tabs"), "Biome does it.");
	await p.browser.click(line("tabs"));
	await p.browser.wait(`document.querySelector('${note("tabs")}').children.length === 1`);
	await remember({ op: "delete", slug: "tabs" });
	await p.browser.wait(`document.querySelector('${note("tabs")}') === null`);

	await p.browser.click(`${acts("phone")}:last-of-type`);
	await p.browser.settled("[data-things-confirm-popover] button:last-of-type");
	await picture("forget");
	await p.browser.click("[data-things-confirm-popover] button:last-of-type");
	await shows("[data-memory-screen]", "Nothing yet.");
	assert.equal(await is(`document.querySelector('${ALL}') === null`), true);
});

/** Where the page, its column and the pane around it stand, and whether the page is longer than it shows. */
const PLACES = `(() => {
	const page = document.querySelector("[data-memory-screen]");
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
type Spots = { page: number[]; around: number[]; column: number[]; bar: number; longer: boolean };

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone's width", { ...PHONE, phone: false }],
] as const)
	it(`scrolls as the whole pane, its column still in the middle, at a ${name}`, LIMITED, async () => {
		await notes("owner");
		// Room for the whole page, and a bar that takes some of it: the tests' browser hides its own.
		await p.browser.size({ ...viewport, height: 2400 });
		// It was opened on a phone: on a desktop the sidebar comes beside it.
		if (viewport === DESKTOP) await p.browser.settled(ROW);
		await p.browser.evaluate(`(() => {
			const bars = new CSSStyleSheet();
			bars.replaceSync("::-webkit-scrollbar { width: 15px }");
			document.adoptedStyleSheets.push(bars);
		})()`);
		const before = await p.browser.evaluate<Spots>(PLACES);
		assert.equal(before.longer, false);
		assert.deepEqual(before.page, before.around);
		assert.equal(before.bar, 30, "room for the bar, on both sides");
		assert.equal(before.column[0], before.column[1]);
		await remember({ op: "update", slug: "phone", body: `The end.${"\n\nMore of it.".repeat(60)}` });
		await p.browser.click(line("phone"));
		await shows(note("phone"), "The end.");
		assert.deepEqual(await p.browser.evaluate<Spots>(PLACES), { ...before, longer: true });
		// The wheel, beside the column.
		const { x, y } = await p.browser.box("[data-memory-screen]");
		await p.browser.call("Input.dispatchMouseEvent", {
			type: "mouseWheel",
			x: x + 4,
			y: y + 200,
			deltaX: 0,
			deltaY: 300,
		});
		await p.browser.wait(`document.querySelector("[data-memory-screen]").scrollTop > 0`);
	});

it("lets someone who can only read see and copy the notes, not forget it", LIMITED, async () => {
	await notes("guest");
	await p.browser.click(line("tabs"));
	await shows(note("tabs"), "The formatter does it.");
	assert.match(await copies(acts("tabs")), /The formatter does it\.\n$/);
	assert.match(await copies(ALL), /^## phone[\s\S]*## tabs/);
	assert.doesNotMatch(await p.browser.text("[data-memory-screen]"), /Forget/);
	await picture("guest");
});

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`is made with + New in a project without a team, on a ${name}`, LIMITED, async () => {
		p = await openPage(
			{
				plugins: PLUGINS,
				viewport,
				as: async (server) => {
					w = await Places.on(server);
					project = await w.project("Site");
					session = await w.session(project, "Chat");
					return w.me;
				},
			},
			context,
		);
		const rail = async () => {
			if (viewport === PHONE) await openDrawer(p.browser);
		};
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await rail();
		await p.browser.settled(`[data-coding-row="${project}"]`);
		assert.equal(await is(`document.querySelector("${ROW}") === null`), true);
		// The first menu in the list is the project's own; on a desktop it shows under the mouse.
		await p.browser.evaluate(`document.querySelector("li [data-coding-more]").click()`);
		await p.browser.settled('[data-coding-action="pi.coding.new"]');
		await picture(`menu-${name}`);
		await p.browser.click('[data-coding-action="pi.coding.new"]');
		await p.browser.settled("[data-things-add-thing]");
		await picture(`add-${name}`);
		await p.browser.click(`[data-things-make="${MemoryKind.name}"]`);
		await p.browser.settled("[data-memory-screen]");
		await shows("[data-memory-screen]", "Nothing yet. Tell an agent here “Remember: …”.");
		await picture(`made-${name}`);
		// Written by an agent, it shows at once; the row leads back to it.
		const [made] = await w.memories(project);
		await w.remember(session, made!, { op: "add", slug: "tabs", kind: "decision", line: "Tabs", body: "So." });
		await shows(note("tabs"), "Tabs");
		await p.open(`/at/w/${session}?app=${CodingApp}`);
		await rail();
		await p.browser.settled(ROW);
		assert.equal(await p.browser.text(ROW), "Memory");
		await picture(`row-${name}`);
		await p.browser.click(ROW);
		await shows(note("tabs"), "Tabs");
	});
