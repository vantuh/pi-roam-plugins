// "Open changes" on the question about a landing: the Changes pane shows just the commit that would land, whatever the
// branch has been through, and comments sent from there answer nothing. The browser's part runs only when asked:
// `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=projects/test/quiet-chromium.sh npm test`.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Vcs } from "@earendil-works/pi-roam/v1/vcs";
import { repositoryOf } from "../../projects/test/repository.ts";
import { ASKED_CHANGE } from "../questions.ts";
import type { TaskRow } from "../store/tables.ts";
import { commit, git, World } from "./world.ts";

let p: OpenedPage | undefined;
let w: World;
afterEach(async () => {
	await p?.close(context);
	p = undefined;
	await w?.close();
});

/** What the Changes pane of the task's session shows a person as "All changes". */
const pane = async ({ session, worktree }: TaskRow) => {
	const one = await w.root(async (ctx) => (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value);
	const at = { machine: one as string as MachineId, folder: worktree as FolderPath };
	return w.server.host.root(
		async (ctx) => {
			const review = await ctx.get(Vcs, { session });
			const read = await review.stack({ at }, ctx);
			assert.equal(read.kind, "repository");
			const { stack } = read as Extract<typeof read, { kind: "repository" }>;
			const range = { from: stack.revisions.at(-1)!.revision, to: stack.revisions[0]!.revision };
			const { files } = await review.files({ at, range }, ctx);
			const patch = await review.patch({ at, range, path: files[0]!.path }, ctx);
			return { stack, files: files.map(({ path }) => path), patch: patch.text };
		},
		context,
		{ principal: w.me },
	);
};

const isAsked = ({ request }: TaskRow) => request !== "";

describe("the Changes pane while a person is asked", () => {
	it("shows the task alone, though others aren't pushed, are merged in, and something isn't committed", async () => {
		w = await new World().open();
		// `origin/main` stays behind: nothing here is ever pushed.
		git(w.repo, "update-ref", "refs/remotes/origin/main", "main");
		commit(w.repo, "before.js", "1;\n", "another task");
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "one\n");
		commit(w.repo, "meanwhile.js", "2;\n", "one more task");
		git(row.worktree, "merge", "-q", "--no-edit", "main");
		commit(row.worktree, "b.md", "two\n");
		assert.deepEqual((await pane(row)).files, ["a.md", "b.md", "before.js", "meanwhile.js"], "Pi Roam by itself");

		await w.submit(row.session, "docs: a and b\n\nMore words.");
		const asked = await w.task("asked", isAsked);
		writeFileSync(join(row.worktree, "scratch.js"), "3;\n");
		const { stack, files, patch } = await pane(row);
		assert.deepEqual(files, ["a.md", "b.md"]);
		assert.match(patch, /^\+one$/m);
		assert.equal(stack.backend, ASKED_CHANGE);
		assert.equal(stack.branch, row.gitBranch);
		assert.equal(stack.base?.name, "main");
		assert.deepEqual(
			stack.revisions.map(({ revision, title, author }) => ({ revision, title, author })),
			[{ revision: asked.merged, title: "docs: a and b", author: "Test" }],
		);
		await w.answer(false);
		await w.task("back at work", ({ state }) => state === "working");
		assert.equal((await pane(row)).stack.backend, "git");
	});

	it("shows a task on a feature branch without the rest of the feature", async () => {
		w = await new World().open();
		git(w.repo, "branch", "develop");
		await w.asMe((ref, ctx) => ref.change!({ change: { mode: "feature" } }, ctx));
		await w.land(await w.started("One", "login"));
		const two = await w.started("Two", "login");
		commit(two.worktree, "two.md", "two\n");
		await w.submit(two.session);
		await w.task("asked", isAsked, "Two");
		const { stack, files } = await pane(two);
		assert.deepEqual(files, ["two.md"]);
		assert.equal(stack.base?.name, "feature/login");
	});
});

describe("a coordinator that goes on while a person is asked", () => {
	it("lands what they were shown, not what it committed since", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "shown\n");
		await w.submit(row.session);
		const asked = await w.task("asked", isAsked);
		commit(row.worktree, "a.md", "later\n");
		assert.match((await pane(row)).patch, /^\+shown$/m);
		await w.answer(true);
		const landed = await w.task("landed", ({ state }) => state === "landed");
		assert.equal(landed.landed, asked.merged);
		assert.equal(git(w.repo, "show", "main:a.md"), "shown");
		await w.task("cleaned up", ({ cleaned }) => cleaned === 1);
		assert.equal(git(w.repo, "show", `${row.gitBranch}:a.md`), "later", "its later work stays on its branch");
	});

	it("can't submit over a yes that was just given", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "shown\n");
		await w.submit(row.session);
		await w.task("asked", isAsked);
		commit(row.worktree, "a.md", "later\n");
		await w.answer(true);
		await assert.rejects(w.submit(row.session), /just answered|nothing to submit now/);
		await w.task("landed", ({ state }) => state === "landed");
		assert.equal(git(w.repo, "show", "main:a.md"), "shown");
	});

	it("can submit again, which takes the open question back and asks about the new one", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "first\n");
		await w.submit(row.session, "docs: first");
		const first = await w.task("asked", isAsked);
		commit(row.worktree, "a.md", "second\n");
		await w.submit(row.session, "docs: second");
		const second = await w.task("asked again", ({ request }) => request !== "" && request !== first.request);
		assert.match((await pane(row)).patch, /^\+second$/m);
		const answered = await w.answer(true);
		assert.equal(answered.input.message, "docs: second", "the first question is gone");
		const landed = await w.task("landed", ({ state }) => state === "landed");
		assert.equal(landed.landed, second.merged);
		assert.equal(git(w.repo, "show", "main:a.md"), "second");
	});
});

const LINK = "[data-team-open-changes]";
const YES = "[data-team-question] button";
const AREA = "[data-coding-area]";
const FILES = `[...document.querySelectorAll("[data-vcs-pane] [data-vcs-file]")].map((each) => each.dataset.vcsFile)`;

/** Team and `beside` in a browser, on the plugins of Pi Roam but `leaveOut`; one task is asked about. */
async function page(viewport: typeof DESKTOP, beside: readonly string[] = [], leaveOut: readonly string[] = []) {
	const others = ["kanban", "memory", "projects", "panes-as-tabs"].filter((name) => !beside.includes(name));
	const repository = await repositoryOf(["team", ...beside], others);
	after(() => repository.remove());
	p = await openPage({ plugins: [repository.root, TEST_MODEL_PROVIDER], as: owner, viewport, leaveOut }, context);
	w = await new World().open({ coordinator: ["I'll say which."] }, { checks: ["test -f README.md"] }, p);
	git(w.repo, "update-ref", "refs/remotes/origin/main", "main");
	commit(w.repo, "before.js", "1;\n", "another task");
	const row = await w.started("Say what the site is");
	commit(row.worktree, "README.md", "# Site\n\nIt sells books.\n");
	return { browser: p.browser, row, chat: `/at/w/${row.session}?app=${CodingApp}` };
}

const shown = (pane: string) => p!.browser.wait(`document.querySelector('${AREA}')?.dataset.codingArea === "${pane}"`);
const only = (file: string) => p!.browser.wait(`JSON.stringify(${FILES}) === '["${file}"]'`);

/**
 * The question stands still in the chat. It is drawn after the rows around it, and only a frame later the chat scrolls to
 * its end: a press between the two misses, faster than any person's.
 */
const questionStands = () =>
	p!.browser.wait(`(() => {
		const { scrollTop, clientHeight, scrollHeight } = document.querySelector("[data-transcript-scroller]");
		return document.querySelector("${YES}") !== null && scrollHeight - clientHeight - scrollTop < 2;
	})()`);

/** The pane shows its code, over the whole width beside the sidebar. */
async function wide(): Promise<void> {
	await p!.browser.wait(`document.querySelector('[data-vcs-line="new:3"]') !== null`);
	const [pane, area] = [await p!.browser.box("[data-vcs-pane]"), await p!.browser.box(AREA)];
	assert.ok(pane.width > area.width - 40, `${pane.width} of ${area.width}`);
}

/** A picture to look at, when `TEAM_PICTURES` names a folder. */
async function picture(name: string): Promise<void> {
	const folder = process.env.TEAM_PICTURES;
	if (folder !== undefined) await p!.browser.screenshot(`${folder}/${name}.png`);
}

const LIMITED = { skip: BROWSER_SKIP, timeout: 120_000 };

describe("the way from the question to the Changes pane", () => {
	it(
		"opens a pane that was read before the task was submitted, takes comments, and merges after it",
		LIMITED,
		async () => {
			const { browser, row, chat } = await page(DESKTOP, ["panes-as-tabs", "theme"]);
			// Open already as a tab, and read as Pi Roam reads it: with the other task.
			await p!.open(chat);
			await shown("transcript");
			await browser.evaluate(`(() => {
			const link = document.createElement("a");
			link.href = "/at/w/${row.session}/-/~side/pi.vcs.changes?app=${CodingApp}";
			document.body.append(link);
			link.click();
			link.remove();
		})()`);
			await browser.wait(`${FILES}.includes("before.js")`);
			await browser.back();
			await shown("transcript");
			await w.submit(row.session, "docs: say what the site is");
			await browser.settled(LINK);
			await picture("card-desktop");
			await browser.click(LINK);
			await shown("side:pi.vcs.changes");
			await only("README.md");
			await picture("changes-desktop");

			await browser.click('[data-vcs-line="new:3"]');
			await browser.type("[data-vcs-comment-text]", "Say which books.");
			await browser.click("[data-vcs-comment-save]");
			await browser.settled("[data-vcs-send]");
			await picture("comment-desktop");
			await browser.click("[data-vcs-send]");
			await browser.wait(`document.querySelector("[data-vcs-send]") === null`);
			await browser.back();
			await shown("transcript");
			await browser.wait(
				`document.querySelector("[data-transcript-scroller]").textContent.includes("I'll say which.")`,
			);
			assert.equal((await w.task("still asked", isAsked)).state, "asking");
			await questionStands();
			await browser.click(YES);
			await w.task("landed", ({ state }) => state === "landed");
			await browser.settled("[data-team-given]");
			assert.equal(await browser.evaluate(`document.querySelector('${LINK}') === null`), true);
			await picture("landed-desktop");
			await p!.open(chat);
			await browser.settled("[data-team-given]");
			assert.equal(await browser.evaluate(`document.querySelector('${LINK}') === null`), true);
			assert.deepEqual(browser.errors, []);
		},
	);

	for (const [name, viewport] of [
		["desktop", DESKTOP],
		["phone", PHONE],
	] as const)
		it(`leads from the Inbox to the session with the pane open, and back, on a ${name}`, LIMITED, async () => {
			const { browser, row } = await page(viewport, ["panes-as-tabs", "theme"]);
			await w.submit(row.session, "docs: say what the site is");
			const { request } = await w.task("asked", isAsked);
			await w.placed(request);
			const things = await thingsStore(p!.server.host, context);
			await p!.open(`/w/${things.pi}/-/~inbox/${request}?app=${CodingApp}`);
			await browser.settled(YES);
			const before = await browser.box(YES);
			await browser.settled(LINK);
			const moved = Math.abs((await browser.box(YES)).y - before.y);
			assert.ok(moved < 10, `the link's coming moved the button by ${moved}px`);
			await picture(`inbox-${name}`);
			const { height } = await browser.box(LINK);
			assert.ok(height >= 24, `${height}px to press`);
			await browser.click(LINK);
			await shown("side:pi.vcs.changes");
			await only("README.md");
			await wide();
			await picture(`inbox-changes-${name}`);
			await browser.back();
			await browser.settled(YES);
			await browser.click(YES);
			await w.task("landed", ({ state }) => state === "landed");
			await browser.wait(`document.querySelector('${LINK}') === null`);
			assert.deepEqual(browser.errors, []);
		});

	for (const off of ["vcs", "git"])
		it(`isn't offered with Pi Roam's ${off} plugin off, and the question works as ever`, LIMITED, async () => {
			const { browser, row, chat } = await page(DESKTOP, [], [off]);
			await w.submit(row.session, "docs: say what the site is");
			await w.task("asked", isAsked);
			await p!.open(chat);
			await browser.settled(YES);
			// Long enough for a link that would come late.
			await new Promise((next) => setTimeout(next, 1_500));
			assert.equal(await browser.evaluate(`document.querySelector('${LINK}') === null`), true);
			await browser.click(YES);
			await w.task("landed", ({ state }) => state === "landed");
			assert.deepEqual(browser.errors, []);
		});
});
