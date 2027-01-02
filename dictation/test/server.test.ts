// A recording on the server, with a stand-in for the transcriber: whole or not at all, and once, whatever becomes of the
// connection that brought it.

import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { repositoryOf } from "../../projects/test/repository.ts";
import { Dictation } from "../contract.ts";
import { hearsAlways } from "./transcriber.ts";

const model = hearsAlways("Fix the login");
/** Half a second of silence. */
const pcm = Buffer.alloc(16_000).toString("base64");

let repository: Awaited<ReturnType<typeof repositoryOf>>;
let t: TestServer;
before(async () => {
	repository = await repositoryOf(["dictation", "read-aloud"], ["limits"]);
	t = await testServer({ plugins: [repository.root] }, context);
});
after(async () => {
	await t?.close(context);
	await repository?.remove();
});

it("is heard whole, and once over a new connection", async () => {
	const connect = async () => {
		const client = await t.client(await owner(t, context), context);
		return { client, dictation: await client.get(Dictation, {}, context) };
	};
	const take = { id: crypto.randomUUID(), parts: 2 };
	const said = { ...take, language: "en" } as const;

	const first = await connect();
	await first.dictation.audio({ id: take.id, seq: 1, pcm }, context);
	await assert.rejects(first.dictation.transcribe(said, context), /didn't arrive/);
	assert.equal(model.heard(), 0);
	await first.client.close(context);

	const second = await connect();
	assert.deepEqual((await second.dictation.missing(take, context)).parts, [0]);
	await second.dictation.audio({ id: take.id, seq: 0, pcm }, context);
	model.fail(true);
	await assert.rejects(second.dictation.transcribe(said, context), /The model broke/);
	model.fail(false);
	assert.equal((await second.dictation.transcribe(said, context)).text, "Fix the login");
	await second.client.close(context);

	const third = await connect();
	assert.deepEqual((await third.dictation.missing(take, context)).parts, []);
	assert.equal((await third.dictation.transcribe(said, context)).text, "Fix the login");
	assert.equal(model.heard(), 2, "the one that failed, and one more");
});
