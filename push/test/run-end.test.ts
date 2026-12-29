// A finished run on a real server with a faux model: the session's worker tells the server, which posts a Web Push
// to the device turned on. The device is made up and its push service is a stand-in, so nothing leaves the machine.

import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { afterEach, beforeEach, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { Push } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/made-up";

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	mock.restoreAll();
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

// Without a push it would wait forever.
it("sends a push to the device turned on when a run finishes", { timeout: 60_000 }, async () => {
	const pushed = Promise.withResolvers<void>();
	const posts: { url: string; init: RequestInit | undefined }[] = [];
	mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
		posts.push({ url: input instanceof Request ? input.url : String(input), init });
		pushed.resolve();
		return new Response(null, { status: 201 });
	});

	const device = createECDH("prime256v1");
	await t.host.root(
		async (ctx) => {
			const push = await ctx.get(Push, {});
			await push.prepare({ contact: "me@example.com" }, ctx);
			const p256dh = device.generateKeys("base64url");
			await push.subscribe({ endpoint: ENDPOINT, p256dh, auth: randomBytes(16).toString("base64url") }, ctx);
		},
		context,
		{ principal: await owner(t, context) },
	);

	h.respond([fauxAssistantMessage([fauxText("Done.")])]);
	assert.equal((await h.ask("Go.", context)).status, "done");
	await pushed.promise;
	assert.deepEqual(
		posts.map(({ url, init }) => [url, init?.method, new Headers(init?.headers).get("Content-Encoding")]),
		[[ENDPOINT, "POST", "aes128gcm"]],
	);
});
