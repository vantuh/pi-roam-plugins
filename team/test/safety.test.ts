// What must not happen, whatever a person, an agent or git's settings do meanwhile: work lost, code landing unreviewed, a
// task stuck without a word.

import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it, mock } from "node:test";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { Finding } from "../contract.ts";
import { fingerprintOf } from "../landing/git.ts";
import { setArchived } from "../sessions/sessions.ts";
import { reviewGate } from "../tasks/review-and-submit.ts";
import { commit, git, World } from "./world.ts";

let w: World;
afterEach(() => w?.close());

const branches = () => git(w.repo, "branch", "--format=%(refname:short)").split("\n");

describe("a person's work", () => {
	it("stays: commits after the submission, on their branch", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "a\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
		commit(row.worktree, "later.md", "later\n");
		await w.answer(true);
		const done = await w.task("cleaned up", ({ cleaned }) => cleaned === 1);
		assert.equal(done.state, "landed");
		assert.match(done.detail, /didn't land stay on the git branch/);
		assert.equal(git(w.repo, "show", `${row.gitBranch}:later.md`), "later");
	});

	it("stays: an ignored file in the checkout where a landing would put one", async () => {
		w = await new World().open();
		appendFileSync(join(w.repo, ".git/info/exclude"), "local.json\n");
		writeFileSync(join(w.repo, "local.json"), "mine\n");
		const row = await w.started("Config");
		writeFileSync(join(row.worktree, "local.json"), "theirs\n");
		git(row.worktree, "add", "-f", "local.json");
		git(row.worktree, "commit", "-qm", "config");
		await w.verdict(row.session, "HEAD");
		await w.submit(row.session);
		await w.answer(true);
		await w.task("refused", ({ detail }) => detail.includes("in the way"));
		assert.equal(readFileSync(join(w.repo, "local.json"), "utf8"), "mine\n");
	});

	it("stays: a closed task's worktree with changes, or off its branch", async () => {
		w = await new World().open();
		const dirty = await w.started("Dirty");
		writeFileSync(join(dirty.worktree, "draft.md"), "draft\n");
		const off = await w.started("Off");
		git(off.worktree, "checkout", "-q", "--detach");
		commit(off.worktree, "off.md", "off\n");
		for (const { task } of [dirty, off]) await w.asMe((ref, ctx) => ref.close!({ task }, ctx));
		for (const { title, worktree } of [dirty, off]) {
			await w.task("kept", ({ cleaned, detail }) => cleaned === 1 && detail.includes("is kept"), title);
			assert.ok(existsSync(worktree));
		}
	});
});

describe("the review", () => {
	const review = (code: string, ...severities: Finding["severity"][]) => ({
		task: "t" as never,
		at: 1,
		commit: "aaaaaaaaaaaa",
		code,
		findings: severities.map((severity) => ({ file: "a.js", line: 1, severity, why: "x" })),
	});
	const gate = (code: string, ...reviews: ReturnType<typeof review>[]) =>
		reviewGate(code, "bbbbbbbbbbbb", "main", reviews);

	it("holds for the code it read, and stops a third round", () => {
		assert.equal(gate(""), "");
		assert.match(gate("1"), /nobody reviewed/);
		assert.equal(gate("1", review("1", "P2")), "");
		assert.match(gate("2", review("1")), /changed since/);
		assert.match(gate("1", review("1", "P1")), /found 1 that block/);
		assert.match(gate("3", review("1", "P0"), review("2", "P1"), review("3", "P1")), /ask a person/);
		assert.equal(gate("4", review("1", "P0"), review("2", "P1"), review("4")), "");
	});

	it("names code by all of it: large, coloured by git's settings, moved by a space", async () => {
		w = await new World().open();
		git(w.repo, "config", "color.ui", "always");
		git(w.repo, "config", "color.diff", "always");
		git(w.repo, "checkout", "-qb", "work");
		const code = async () => fingerprintOf(w.repo, git(w.repo, "rev-parse", "HEAD"), "main");
		commit(w.repo, "notes.md", "text\n");
		assert.equal(await code(), "");
		commit(w.repo, "b.py", "if a:\n    go()\n");
		const first = await code();
		assert.notEqual(first, "");
		commit(w.repo, "b.py", "if a:\n  pass\ngo()\n");
		commit(w.repo, "zz.lock", `${"x".repeat(99)}\n`.repeat(30_000));
		const second = await code();
		assert.notEqual(second, first);
		commit(w.repo, "b.py", "if a:\n  pass\n  go()\n");
		assert.notEqual(await code(), second);
	});
});

describe("a task goes on, or says why not", () => {
	it("when watching another team's coordinators fails each time", async () => {
		w = await new World().open();
		const { session } = await w.started("Quiet");
		const { host } = w.server;
		const { now } = Date;
		const root = host.root.bind(host);
		let ahead = 0;
		let failures = 0;
		try {
			// A coordinator that rests for a minute is asked for an open question, in its session's name; that fails here.
			mock.method(Date, "now", () => now() + ahead);
			mock.method(host, "root", ((fn, from, options) => {
				const as = options?.principal;
				if (as?.kind !== "worker" || as.session !== session) return root(fn, from, options);
				failures++;
				return Promise.reject(new Error("refused by the test"));
			}) as typeof host.root);
			for (let tries = 0; failures === 0; tries++) {
				assert.ok(tries < 100, "nothing failed");
				ahead += 5_000;
				await new Promise((next) => setTimeout(next, 100));
			}
			const other = await new World().open({}, {}, { server: w.server, as: w.me });
			await other.started("Docs").finally(() => other.close());
		} finally {
			mock.restoreAll();
		}
	});

	it("when its target is gone, or git is set to never fast-forward", async () => {
		w = await new World().open();
		git(w.repo, "config", "merge.ff", "false");
		git(w.repo, "branch", "rel");
		await w.asMe((ref, ctx) => ref.change!({ change: { target: "rel" } }, ctx));
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "a\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
		git(w.repo, "branch", "-D", "rel");
		await w.answer(true);
		const back = await w.task("given back", ({ state }) => state === "working");
		assert.match(back.detail, /there is no branch rel/);
	});

	it("when the project's folder changes while a person is asked", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "a\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
		const other = join(w.base, "other");
		mkdirSync(other);
		git(other, "init", "-qb", "main");
		git(other, "config", "user.name", "Test");
		git(other, "config", "user.email", "test@example.com");
		commit(other, "x", "x\n");
		await w.asMe((ref, ctx) => ref.change!({ change: { folder: other } }, ctx));
		await w.answer(true);
		await w.task("landed", ({ state }) => state === "landed");
		assert.equal(git(w.repo, "show", "main:a.md"), "a");
	});

	it("when its coordinator's model isn't there", async () => {
		w = await new World().open();
		const nobody = { provider: "nope" as ProviderId, model: "nope" as ModelId, thinking: "off" as const };
		await w.asMe((ref, ctx) => ref.change!({ change: { models: { coordinator: nobody } } }, ctx));
		await assert.rejects(
			Promise.race([
				w.started("Docs"),
				w.task("failed", ({ state }) => state === "failed").then(() => Promise.reject(new Error("failed"))),
			]),
			/failed/,
		);
		assert.notEqual((await w.tasks())[0]!.detail, "");
		await w.task("cleaned up", ({ cleaned }) => cleaned === 1);
		assert.deepEqual(branches(), ["main"]);
	});

	it("when its session is archived while a person is asked", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		commit(row.worktree, "a.md", "a\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
		await w.root((ctx) => setArchived(w.project, row.session, true, ctx));
		await w.task("closed", ({ state, cleaned }) => state === "closed" && cleaned === 1);
		assert.equal(git(w.repo, "show", `${row.gitBranch}:a.md`), "a");
	});

	it("after its whole project was archived and came back", async () => {
		w = await new World().open();
		const row = await w.started("Docs");
		const area = await w.area();
		await w.root((ctx) => setArchived(area, w.project as never, true, ctx));
		await new Promise((next) => setTimeout(next, 3_000));
		await w.root((ctx) => setArchived(area, w.project as never, false, ctx));
		assert.equal((await w.tasks())[0]!.state, "working");
		commit(row.worktree, "a.md", "a\n");
		await w.submit(row.session);
		await w.task("asked", ({ request }) => request !== "");
	});

	it("when it waits from its very start, and two start one feature at once", async () => {
		w = await new World().open();
		git(w.repo, "branch", "develop");
		await w.asMe((ref, ctx) => ref.change!({ change: { mode: "feature" } }, ctx));
		const start = (title: string) =>
			w.as(w.main, (ref, ctx) => ref.start!({ title, prompt: "x", call: title, feature: "new" }, ctx));
		const [one, two] = await Promise.all([start("One"), start("Two")]);
		await w.as(w.main, (ref, ctx) => ref.waitFor!({ task: two.task, other: one.task }, ctx));
		await w.task("at work", ({ state }) => state === "working", "One");
		const waiting = await w.task("at work", ({ state }) => state === "working", "Two");
		assert.equal(waiting.waitsFor, one.task);
	});
});
