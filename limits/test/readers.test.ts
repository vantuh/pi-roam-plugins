// What the readers make of the providers' answers, kept in `recorded.ts` with made-up figures.

import assert from "node:assert/strict";
import { after, afterEach, before, it, mock } from "node:test";
import { readAnthropic } from "../providers/anthropic.ts";
import { tried } from "../providers/common.ts";
import { readKiro } from "../providers/kiro.ts";
import { readOpencodeGo } from "../providers/opencode-go.ts";
import { fakeKiro } from "./fake-kiro.ts";
import { ANSWERS, answering } from "./recorded.ts";

const signal = new AbortController().signal;
const TOKEN = "sk-ant-oat01-made-up";

let kiro: Awaited<ReturnType<typeof fakeKiro>>;
before(async () => {
	kiro = await fakeKiro();
});
afterEach(() => mock.restoreAll());
after(() => kiro.remove());

it("reads Anthropic's windows, plan and resets", async () => {
	const asked = answering(ANSWERS);
	assert.deepEqual(await readAnthropic({ headers: { Authorization: `Bearer ${TOKEN}` } }, signal), {
		id: "anthropic",
		name: "Anthropic (Max 5x)",
		buckets: [
			{ label: "5 hours", pct: 12, resetsAt: Date.parse("2027-01-04T15:00:00Z") },
			{ label: "7 days", pct: 95.4, resetsAt: Date.parse("2027-01-08T09:00:00Z") },
		],
		resets: [
			{
				id: "made_up_grant",
				label: "Made-up reset",
				left: 1,
				total: 2,
				endsAt: Date.parse("2027-02-01T00:00:00Z"),
				usable: true,
				reason: null,
			},
		],
	});
	assert.deepEqual(new Set(asked.map(({ token }) => token)), new Set([`Bearer ${TOKEN}`]));
});

it("asks nothing with an API key of Anthropic's: that one has no limits", async () => {
	const asked = answering(ANSWERS);
	assert.equal(await readAnthropic({ apiKey: "sk-ant-api03-made-up" }, signal), undefined);
	assert.deepEqual(asked, []);
});

it("reads OpenCode Go's windows with an API key", async () => {
	const asked = answering(ANSWERS);
	assert.deepEqual(await readOpencodeGo({ apiKey: "made-up" }, signal), {
		id: "opencode-go",
		name: "OpenCode Go",
		buckets: [
			{ label: "5 hours", pct: 3, resetsAt: Date.parse("2027-01-04T15:00:00Z") },
			{ label: "7 days", pct: 40, resetsAt: Date.parse("2027-01-08T09:00:00Z") },
			{ label: "Month", pct: 20, resetsAt: null },
		],
	});
	assert.deepEqual(asked, [{ url: "https://opencode.ai/zen/go/v1/usage", token: "Bearer made-up" }]);
});

it("reads Kiro's credits, and says when kiro-cli fails", async () => {
	const { buckets, ...rest } = (await readKiro(signal))!;
	assert.deepEqual(rest, { id: "kiro", name: "Kiro (KIRO PRO)" });
	assert.deepEqual(
		buckets.map(({ label, pct }) => [label, pct]),
		[["Credits", 12]],
	);
	await kiro.fail(true);
	assert.deepEqual(await tried("kiro", () => readKiro(signal)), {
		id: "kiro",
		name: "Kiro",
		buckets: [],
		error: "kiro-cli acp exited",
	});
});

it("tells a refusal without what the provider wrote", async () => {
	for (const [status, error] of [
		[401, "HTTP 401"],
		[429, "Rate limited (HTTP 429)"],
	] as const) {
		mock.restoreAll();
		mock.method(globalThis, "fetch", async () => new Response("secret of the provider", { status }));
		assert.deepEqual(await tried("opencode-go", () => readOpencodeGo({ apiKey: "made-up" }, signal)), {
			id: "opencode-go",
			name: "OpenCode Go",
			buckets: [],
			error,
		});
	}
});
