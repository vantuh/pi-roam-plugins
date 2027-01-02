// A person's side in a browser: the question in the coordinator's chat merges on a press, the team's view shows it, and a
// chat shows what was said, never the plugin's notes to the model.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, type OpenedPage, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import type { MemoryId } from "../../memory/contract.ts";
import { add, Places } from "../../memory/test/world.ts";
import { openDrawer } from "../../projects/test/drawer.ts";
import { commit, git, PLUGINS, WITH_MEMORY, World } from "./world.ts";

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
	await keepsHeight();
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

	await w.started("Another one");
	const link = `a[href*="${w.team}"]`;
	await p.browser.settled(link);
	await p.browser.click(link);
	await p.browser.settled("[data-team-screen]");
	await picture("team");
	assert.match(
		await p.browser.text("[data-team-screen]"),
		/Another one[\s\S]*Say what the site is[\s\S]*How work lands/,
	);
});

/**
 * The open chat's answered card stays as high as it is while Pi Roam takes its words away and reads them again, which it
 * does whenever a session is made. On an iPhone the chat jumped by what was missing.
 */
async function keepsHeight(): Promise<void> {
	await p.browser.evaluate(`(() => {
		const card = document.querySelector("[data-reveal-border]:has(> [data-team-question])");
		const height = () => Math.round(card.getBoundingClientRect().height);
		window.cardSeen = { whole: height(), without: [] };
		new MutationObserver(() => {
			if (card.querySelector("[data-team-question]") === null) window.cardSeen.without.push(height());
		}).observe(card, { childList: true });
	})()`);
	await w.started("Something else");
	await p.browser.wait("window.cardSeen.without.length > 0");
	await p.browser.settled("[data-team-given] [data-team-given-by]");
	const { whole, without } = await p.browser.evaluate<{ whole: number; without: number[] }>("window.cardSeen");
	assert.ok(whole > 100);
	assert.deepEqual([...new Set(without)], [whole]);
}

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

/** The memory of the team's project, which is there a moment after the team. */
async function memory(): Promise<MemoryId> {
	for (let tries = 0; tries < 50; tries++) {
		const [thing] = await new Places(p.server, w.me).memories(w.project);
		if (thing !== undefined) return thing;
		await new Promise((next) => setTimeout(next, 100));
	}
	throw new Error("the project got no memory");
}

it("shows nothing of the notes to the model in Main's chat", { skip: BROWSER_SKIP }, async () => {
	p = await openPage({ plugins: WITH_MEMORY, as: owner, viewport: DESKTOP }, context);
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

	await new Places(p.server, w.me).remember(w.main, await memory(), add("tabs"));
	await say("And now?", "Second answer.");
	const said = [/Tell me about the team/, /First answer\./, /And now\?/, /Second answer\./];
	await onlySaid(said, 2);
	await p.browser.reload();
	await p.browser.wait(`document.querySelector("[data-transcript-scroller]")?.textContent.includes("Second answer.")`);
	await picture("reloaded");
	await onlySaid(said, 2);
});

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(
		`has the project's memory beside the team in the sidebar, and the page says who writes it, on a ${name}`,
		{
			skip: BROWSER_SKIP,
		},
		async () => {
			p = await openPage({ plugins: WITH_MEMORY, as: owner, viewport }, context);
			w = await new World().open({}, {}, p);
			await p.open(`/at/w/${w.main}?app=${CodingApp}`);
			if (name === "phone") await openDrawer(p.browser);
			const row = `[data-coding-thing="${await memory()}"]`;
			await p.browser.settled(row);
			assert.equal(await p.browser.text(row), "Memory");
			await picture(`memory-row-${name}`);
			await p.browser.click(row);
			await p.browser.settled("[data-memory-screen]");
			assert.equal(await p.browser.text("[data-memory-screen]"), "Nothing yet. Tell Main “Remember: …”.");
		},
	);
