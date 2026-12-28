// The models on the machine and the download of one, over a made-up cache and a small file for a model.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, it } from "node:test";
import type { Download } from "../../read-aloud/download.ts";
import type { OfferId } from "../contract.ts";
import { ModelStore, type ModelsNow, modelPaths } from "../models.ts";

const MODEL = "a model";
let web: Server;
let hub: string;
let origin: string;

before(async () => {
	web = createServer((request, response) =>
		request.url === "/there" ? response.end(MODEL) : response.writeHead(404).end(),
	);
	await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
	origin = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
});
beforeEach(() => {
	hub = mkdtempSync(join(tmpdir(), "dictation-models-"));
});
after(() => web.close());

const PATHS = {
	"parakeet-ultra": "models--handy-computer--parakeet-ultra-gguf/snapshots/new/parakeet-ultra-Q8_0.gguf",
	"whisper-turbo":
		"models--handy-computer--whisper-large-v3-turbo-gguf/snapshots/new/whisper-large-v3-turbo-Q8_0.gguf",
};
const file = (id: OfferId, url: string): Download => ({
	path: PATHS[id],
	url: origin + url,
	size: MODEL.length,
	sha256: createHash("sha256").update(MODEL).digest("hex"),
});
const phases = ({ offers }: ModelsNow) => Object.fromEntries(offers.map(({ id, phase }) => [id, phase]));

it("downloads a model to where the models are looked for, and says why one failed", async () => {
	const told: ModelsNow[] = [];
	const store = new ModelStore((now) => told.push(now), hub, {
		"parakeet-ultra": file("parakeet-ultra", "/there"),
		"whisper-turbo": file("whisper-turbo", "/gone"),
	});
	store.look();
	assert.deepEqual(phases(told.at(-1)!), { "parakeet-ultra": "missing", "whisper-turbo": "missing" });
	const ultra = store.download("parakeet-ultra");
	assert.equal(phases(told.at(-1)!)["parakeet-ultra"], "downloading");
	await Promise.all([ultra, store.download("whisper-turbo")]);
	assert.deepEqual(phases(told.at(-1)!), { "parakeet-ultra": "here", "whisper-turbo": "failed" });
	assert.match(told.at(-1)!.offers[1]!.problem ?? "", /404/);
	assert.deepEqual(modelPaths(hub), [join(hub, PATHS["parakeet-ultra"])]);
	rmSync(hub, { recursive: true });
});

it("knows a model that another program brought, under any revision", () => {
	const other = join(hub, PATHS["parakeet-ultra"].replace("/new/", "/old/"));
	mkdirSync(dirname(other), { recursive: true });
	writeFileSync(other, "");
	const told: ModelsNow[] = [];
	new ModelStore((now) => told.push(now), hub).look();
	assert.deepEqual(phases(told.at(-1)!), { "parakeet-ultra": "here", "whisper-turbo": "missing" });
	assert.deepEqual(
		told.at(-1)!.models.map((model) => model.path),
		[other],
	);
	rmSync(hub, { recursive: true });
});
