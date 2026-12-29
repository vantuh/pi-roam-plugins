// A person's side in a browser: the question in the coordinator's chat merges on a press, the team's view shows it, and a
// chat shows what was said, never the plugin's notes to the model.
// Runs only when asked: `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=<chromium> npm test`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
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
	await p.browser.type("[data-team-question] textarea", "Shorter, please.");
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
