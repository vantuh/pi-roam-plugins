// A session's run ends on a real server: the device turned on gets a Web Push, unless it was stopped or somebody is at a
// page of Pi. The device is made up and its push service is a stand-in, so nothing leaves the machine.

import assert from "node:assert/strict";
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { after, afterEach, it, mock } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type PiRoamPrincipal,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl, type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { Push } from "../contract.ts";

const repository = await repositoryOf(["push"], ["finished"]);
after(() => repository.remove());
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/made-up";

/** Longer than a run's end takes to be told: the wait for the next run, then for the pages' answer. */
const TOLD_MS = 7000;

const device = createECDH("prime256v1");
const p256dh = device.generateKeys("base64url");
const auth = randomBytes(16);

let t: TestServer;
let p: OpenedPage | undefined;
let me: Awaited<ReturnType<typeof owner>>;
/** What the device got, as `title: body`. */
let got: string[];
/** What its push service answers. */
let status: number;

/** Turns the device on for `server`, whose pushes arrive in `got`. */
async function start(server: TestServer): Promise<void> {
	t = server;
	me = await owner(t, context);
	got = [];
	status = 201;
	const real = globalThis.fetch;
	mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
		if (input !== ENDPOINT) return real(input, init);
		const { title, body } = JSON.parse(decrypted(init?.body as Uint8Array)) as { title: string; body: string };
		got.push(`${title}: ${body}`);
		return new Response(null, { status });
	});
	await atPush(async (push, ctx) => {
		await push.prepare({ contact: "me@example.com" }, ctx);
		await push.subscribe({ endpoint: ENDPOINT, p256dh, auth: auth.toString("base64url") }, ctx);
	});
}

afterEach(async () => {
	mock.restoreAll();
	if (p === undefined) await t?.close(context);
	else await p.close(context);
	p = undefined;
});

/** One record of `aes128gcm` as the device reads it (RFC 8291). */
function decrypted(body: Uint8Array): string {
	const bytes = Buffer.from(body);
	const [salt, server, sealed] = [bytes.subarray(0, 16), bytes.subarray(21, 86), bytes.subarray(86)];
	const info = Buffer.concat([Buffer.from("WebPush: info\0"), Buffer.from(p256dh, "base64url"), server]);
	const ikm = Buffer.from(hkdfSync("sha256", device.computeSecret(server), auth, info, 32));
	const part = (name: string, size: number) =>
		Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from(`Content-Encoding: ${name}\0`), size));
	const decipher = createDecipheriv("aes-128-gcm", part("aes128gcm", 16), part("nonce", 12));
	decipher.setAuthTag(sealed.subarray(-16));
	// Its last byte only ends the record.
	return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()])
		.subarray(0, -1)
		.toString();
}

const holdPush = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(Push, {});
const atPush = <T>(fn: (push: Awaited<ReturnType<typeof holdPush>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(async (ctx) => fn(await holdPush(ctx), ctx), context, { principal: me });

/** A session, on a model that answers by `script` or on none. */
const session = (name: string, script?: readonly string[]) =>
	t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const provider = script && (await testModelProvider(t, { workspace, by: me, name, script }, ctx));
		const model = provider ? { provider, model: "faux-1" as ModelId, thinking: "off" as const } : null;
		const by = { kind: "person", person: me.person } as const;
		return (await makeWorkspace(things, SessionWorkspace, { workspace, name, input: { model }, by }, ctx)).workspace;
	}, context);

/** Shows a session's row as its plugin would: how its main conversation's run stands, and how many agents work. */
const facts = (row: WorkspaceId, run: SessionSummary["run"], busy = run === "busy" ? 1 : 0) =>
	t.host.root(async (ctx) => {
		const summary = { run, busy, answeredAt: 0 as EpochMs, main: ROOT_MAIN };
		const attention = run === "failed" ? "failed" : busy > 0 ? "working" : "none";
		const touchedAt = Date.now() as EpochMs;
		await setRowFacts(await ctx.get(Things, {}), SessionWorkspace, { row, touchedAt, attention, summary }, ctx);
	}, context);

const controlOf = (ctx: Ctx<PiRoamPrincipal>, session: WorkspaceId) =>
	ctx.get(SessionControl, { session: session as unknown as SessionId });

it("tells how real agents' runs ended, and nothing of a stopped one", { timeout: 60_000 }, async () => {
	await start(await testServer({ plugins: [repository.root, TEST_MODEL_PROVIDER] }, context));
	const send = (workspace: WorkspaceId) =>
		t.host.root(async (ctx) => {
			const author = { kind: "person", person: me.person, name: me.name } as const;
			await (await controlOf(ctx, workspace)).send({ text: "Go.", author, requestId: workspace }, ctx);
		}, context);
	const [answers, fails, stops] = [
		await session("Answers", ["Done."]),
		await session("Fails"),
		await session("Stops", [callAnswer("codemode", { code: "await new Promise(() => {})" })]),
	];
	await Promise.all([answers, fails, stops].map(send));
	await sleep(3000);
	const { stopped } = await t.host.root(async (ctx) => (await controlOf(ctx, stops)).stop({}, ctx), context);
	assert.equal(stopped, true);
	await sleep(TOLD_MS);
	assert.deepEqual(got.sort(), ["Answers: Finished", "Fails: Stopped with an error"]);
});

it("sends once for a run that goes on or whose helper ends last, and says when a push failed", async () => {
	await start(await testServer({ plugins: [repository.root] }, context));
	const errors = mock.method(console, "error", () => {});
	const [goesOn, helper] = [await session("Goes on"), await session("Helper")];
	await facts(goesOn, "busy");
	await facts(helper, "busy", 2);
	await sleep(500);
	await facts(goesOn, "idle");
	await facts(helper, "idle", 1);
	await sleep(1500);
	await facts(goesOn, "busy");
	await sleep(TOLD_MS);
	assert.deepEqual(got, []);

	status = 403;
	await facts(goesOn, "idle");
	await facts(helper, "idle");
	await sleep(TOLD_MS);
	assert.deepEqual(got.sort(), ["Goes on: Finished", "Helper: Finished"]);
	const said = errors.mock.calls.map(({ arguments: words }) => words.map(String).join(" ")).join("\n");
	assert.match(said, /fcm\.googleapis\.com did not take a notification/);
	assert.doesNotMatch(said, /made-up/);
});

it("sends nothing while a page of Pi is in front and in use", { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
	p = await openPage({ plugins: [repository.root], as: owner, viewport: DESKTOP }, context);
	await start(p.server);
	const row = await session("Fix login");
	await p.open("/");
	const pushes = async () => {
		await facts(row, "busy");
		await sleep(500);
		await facts(row, "idle");
		await sleep(TOLD_MS);
		return got.splice(0).length;
	};
	assert.equal(await pushes(), 0, "in front, on another page than the session's");

	await p.browser.evaluate("document.hasFocus = () => false");
	assert.equal(await pushes(), 1, "another window in front");

	await p.browser.evaluate("delete document.hasFocus; const now = Date.now; Date.now = () => now() + 121_000");
	assert.equal(await pushes(), 1, "untouched for two minutes");
	await p.browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 200, y: 200 });
	assert.equal(await pushes(), 0, "touched again");

	await p.browser.open("about:blank");
	assert.equal(await pushes(), 1, "closed");
});
