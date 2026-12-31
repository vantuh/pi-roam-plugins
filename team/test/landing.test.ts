// A task from Main's call to a commit on its target, on a real server with real git: what lets it land and what doesn't.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { commit, git, World } from "./world.ts";

let w: World;
afterEach(() => w?.close());

/** A commit on top of `branch` with nothing new in it. */
const commitTree = (cwd: string, branch: string, message: string) =>
	git(cwd, "commit-tree", `${branch}^{tree}`, "-p", branch, "-m", message);

const show = (branch: string, file: string) => git(w.repo, "show", `${branch}:${file}`);

describe("a task that lands on one branch", () => {
	it("needs a review of its code, passing checks and a person's yes, and becomes one commit", async () => {
		w = await new World().open({}, { checks: ["grep -q 'a = 2' app.js"] });
		const row = await w.started("Change a");
		const wrong = commit(row.worktree, "app.js", "export const a = 3;\n");

		await assert.rejects(w.submit(row.session), /nobody reviewed it/);
		await w.verdict(row.session, wrong);
		await w.submit(row.session);
		const refused = await w.task("refused by the check", ({ state, detail }) => state === "working" && detail !== "");
		assert.match(refused.detail, /the check failed: grep/);
		assert.equal(show("main", "app.js"), "export const a = 1;");

		const right = commit(row.worktree, "app.js", "export const a = 2;\n");
		await assert.rejects(w.submit(row.session), /changed since it was reviewed/);
		await w.verdict(row.session, right, "P1");
		await assert.rejects(w.submit(row.session), /found 1 that block/);
		await w.verdict(row.session, right);
		await w.submit(row.session, "feat(app): set a to 2");

		const asked = await w.answer(true);
		assert.equal(asked.input.title, "Change a");
		assert.equal(asked.input.count, 1);
		const landed = await w.task("landed", ({ state }) => state === "landed");
		assert.equal(git(w.repo, "rev-parse", "main"), landed.landed);
		assert.equal(git(w.repo, "log", "--format=%s"), "feat(app): set a to 2\nfirst");
		// The branch is checked out: its files moved too.
		assert.equal(readFileSync(join(w.repo, "app.js"), "utf8"), "export const a = 2;\n");

		await w.task("cleaned up", ({ cleaned }) => cleaned === 1);
		assert.equal(existsSync(row.worktree), false);
		assert.equal(git(w.repo, "branch", "--format=%(refname:short)"), "main");
	});

	it("goes back to its coordinator with the person's words when they say no", async () => {
		w = await new World().open();
		const row = await w.started("Write docs");
		commit(row.worktree, "README.md", "# Site\n");
		await w.submit(row.session);
		await w.answer(false, "Say more");
		await w.task("back at work", ({ state }) => state === "working");
		assert.equal(git(w.repo, "log", "--format=%s"), "first");
	});

	it("is checked again on what landed meanwhile, without asking twice", async () => {
		w = await new World().open();
		const one = await w.started("One");
		const two = await w.started("Two");
		commit(one.worktree, "one.md", "one\n");
		commit(two.worktree, "two.md", "two\n");
		await w.submit(one.session, "docs: one");
		await w.submit(two.session, "docs: two");
		await w.task("both asked", ({ state }) => state === "asking", "One");
		await w.task("both asked", ({ state }) => state === "asking", "Two");
		await w.answer(true);
		await w.answer(true);
		await w.task("landed", ({ state }) => state === "landed", "One");
		await w.task("landed", ({ state }) => state === "landed", "Two");
		assert.equal(git(w.repo, "rev-list", "--count", "main"), "3");
		assert.equal(show("main", "one.md") + show("main", "two.md"), "onetwo");
	});

	it("hears of a conflict, and of a person's file in the way", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "README.md", "# Mine\n");
		commit(w.repo, "README.md", "# Theirs\n");
		await w.submit(row.session);
		const refused = await w.task("refused", ({ state, detail }) => state === "working" && detail !== "");
		assert.match(refused.detail, /conflicts with main in README\.md/);

		git(row.worktree, "merge", "-q", "-X", "ours", "main");
		writeFileSync(join(w.repo, "README.md"), "not committed\n");
		await w.submit(row.session);
		await w.answer(true);
		const blocked = await w.task("refused", ({ detail }) => detail.includes("in the way"));
		assert.equal(blocked.state, "working");
		assert.equal(readFileSync(join(w.repo, "README.md"), "utf8"), "not committed\n");
	});

	it("hears git's own words when it is no file that is in the way", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "README.md", "# Site\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
		writeFileSync(join(w.repo, ".git/index.lock"), "");
		await w.answer(true);
		const { detail } = await w.task("refused", ({ state }) => state === "working");
		assert.match(detail, /git refused to move main/);
		assert.doesNotMatch(detail, /in the way/);
	});

	it("keeps the work of a task that is concluded", async () => {
		w = await new World().open();
		const row = await w.started("Idea");
		commit(row.worktree, "idea.md", "idea\n");
		await w.as(row.session, (ref, ctx) => ref.conclude!({ note: "Not worth it." }, ctx));
		const closed = await w.task("cleaned up", ({ cleaned }) => cleaned === 1);
		assert.equal(closed.state, "closed");
		assert.equal(show(row.gitBranch, "idea.md"), "idea");
		assert.equal(existsSync(row.worktree), false);
	});
});

describe("tasks that land on a feature branch", () => {
	it("share a branch made from the remote's base, pushed with a merge request only after a yes", async () => {
		w = await new World().open();
		const remote = join(w.base, "remote.git");
		execFileSync("git", ["init", "-q", "--bare", remote]);
		git(w.repo, "remote", "add", "origin", remote);
		git(w.repo, "push", "-q", "origin", "main:develop");
		// The forge's command line: says what it was asked.
		const bin = join(w.base, "bin");
		mkdirSync(bin);
		writeFileSync(
			join(bin, "glab"),
			`#!/bin/sh\n[ "$2" = list ] && exit 0\necho "$@" > '${w.base}/glab'\necho https://forge.example/mr/7\n`,
		);
		chmodSync(join(bin, "glab"), 0o755);
		const path = process.env.PATH;
		process.env.PATH = `${bin}:${path}`;
		try {
			await w.asMe((ref, ctx) => ref.change!({ change: { mode: "feature", pattern: "feat/{name}" } }, ctx));
			await assert.rejects(w.started("No feature named"), /which one/);
			for (const name of ["one", "two"]) {
				const row = await w.started(name, "T-1 login");
				assert.equal(row.target, "feat/T-1-login");
				commit(row.worktree, `${name}.md`, `${name}\n`);
				await w.submit(row.session, `docs: ${name}`);
				await w.answer(true);
				await w.task("landed", ({ state }) => state === "landed", name);
			}
			assert.equal(git(w.repo, "log", "--format=%s", "feat/T-1-login"), "docs: two\ndocs: one\nfirst");
			assert.equal(git(w.repo, "log", "--format=%s", "main"), "first");
			assert.equal(git(remote, "branch", "--format=%(refname:short)"), "develop");

			const mr = { feature: "T-1 login", title: "Login", description: "Both docs" };
			await w.as(w.main, (ref, ctx) => ref.proposeMr!(mr, ctx));
			// What comes to the branch while a person thinks isn't what they agree to.
			const late = commitTree(w.repo, "feat/T-1-login", "late");
			git(w.repo, "update-ref", "refs/heads/feat/T-1-login", late);
			const asked = await w.answer(true);
			assert.deepEqual(asked.input.commits, ["docs: two", "docs: one"]);
			for (let tries = 0; !existsSync(join(w.base, "glab")); tries++) {
				assert.ok(tries < 100, "no merge request was opened");
				await new Promise((next) => setTimeout(next, 100));
			}
			assert.match(
				readFileSync(join(w.base, "glab"), "utf8"),
				/--source-branch feat\/T-1-login --target-branch develop/,
			);
			assert.equal(git(remote, "log", "--format=%s", "feat/T-1-login"), "docs: two\ndocs: one\nfirst");
		} finally {
			process.env.PATH = path;
		}
	});
});

it("lets only Main hand out work and remember, and a coordinator speak for its own task", async () => {
	w = await new World().open();
	const row = await w.started("One");
	const start = { title: "Two", prompt: "x", call: "2" };
	await assert.rejects(
		w.as(row.session, (ref, ctx) => ref.start!(start, ctx)),
		/only Main/,
	);
	const ops = [
		{ op: "add" as const, slug: "tabs", kind: "decision" as const, line: "Tabs, not spaces", body: "Said so." },
	];
	await assert.rejects(
		w.as(row.session, (ref, ctx) => ref.remember!({ ops }, ctx)),
		/only Main/,
	);
	await w.as(w.main, (ref, ctx) => ref.remember!({ ops }, ctx));
	const read = await w.as(row.session, (ref, ctx) => ref.readMemories!({ slugs: ["tabs"] }, ctx));
	assert.equal(read[0]?.body, "Said so.");
	await assert.rejects(w.submit(w.main), /only a task's coordinator/);
});
