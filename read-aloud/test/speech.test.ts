// The download and the speech server's life, over made-up files and a stand-in for `pi-speech` that answers as it does.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import type { VoiceStatus } from "../contract.ts";
import type { Download } from "../download.ts";
import { Speech } from "../speech.ts";

/** Says back what it was asked with, its process and its environment, in place of a WAV; ends with its input. */
const STAND_IN = `#!${process.execPath}
const http = require("node:http");
const server = http.createServer(async (request, response) => {
	if (request.headers.authorization !== "Bearer " + process.env.VOICE_TOKEN) return response.writeHead(401).end();
	let body = "";
	for await (const chunk of request) body += chunk;
	response.end(JSON.stringify({ ...JSON.parse(body), path: request.url, pid: process.pid, secret: process.env.SECRET }));
});
server.listen(0, "127.0.0.1", () => console.log(JSON.stringify({ listening: server.address().port })));
process.stdin.resume().on("end", () => process.exit(0));
`;

const FILES: Record<string, string> = { "/server": STAND_IN, "/voice": "a voice" };
const BREAKS = "a voice in two halves";
let web: Server;
let origin: string;
const folders: string[] = [];

before(async () => {
	web = createServer((request, response) => {
		if (request.url === "/breaks") {
			// Half of it, then the line goes dead; the rest to whoever asks for it.
			const from = /^bytes=(\d+)-$/.exec(request.headers.range ?? "")?.[1];
			if (from !== undefined) response.writeHead(206).end(BREAKS.slice(Number(from)));
			else response.writeHead(200).write(BREAKS.slice(0, 9), () => setTimeout(() => response.destroy(), 50));
			return;
		}
		const file = FILES[request.url ?? ""];
		if (file === undefined) response.writeHead(404).end();
		else response.end(file);
	});
	await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
	origin = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
});
after(async () => {
	web.close();
	for (const folder of folders) await rm(folder, { recursive: true, force: true });
});

const file = (name: string, path: string, content = FILES[name] ?? ""): Download => ({
	path,
	url: origin + name,
	size: Buffer.byteLength(content),
	sha256: createHash("sha256").update(content).digest("hex"),
});

async function speechOf(voice: Download) {
	const folder = await mkdtemp(join(tmpdir(), "read-aloud-"));
	folders.push(folder);
	const told: VoiceStatus[] = [];
	const speech = new Speech(folder, file("/server", "bin/server"), [voice], (status) => told.push(status));
	return { folder, told, speech };
}

const HELLO = { text: "Привіт", language: "uk", voice: "F1" } as const;

const runs = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

it("downloads once, says with a server of its own that gets no secrets, and ends it", async () => {
	process.env.SECRET = "of the Pi";
	const { told, speech } = await speechOf(file("/voice", "models/voice"));
	await speech.look();
	assert.equal(told.at(-1)?.phase, "missing");
	await assert.rejects(speech.say(HELLO), /not downloaded/);
	await speech.setUp();
	assert.deepEqual(told.at(-1), { phase: "ready", percent: 0, problem: null });

	const say = async () => JSON.parse(new TextDecoder().decode(await speech.say(HELLO)));
	const { pid, ...asked } = await say();
	assert.deepEqual(asked, { ...HELLO, voice: "supertonic-F1", speed: 1, path: "/speak" });
	assert.equal((await say()).pid, pid, "the same server says the next one");
	await speech.close();
	while (runs(pid)) await new Promise((resolve) => setTimeout(resolve, 20));
});

it("keeps no file that isn't the one expected, and says why", async () => {
	const { folder, told, speech } = await speechOf({ ...file("/voice", "models/voice"), sha256: "0".repeat(64) });
	await speech.setUp();
	assert.equal(told.at(-1)?.phase, "failed");
	assert.match(told.at(-1)?.problem ?? "", /downloading voice: it isn't the file expected/);
	await assert.rejects(access(join(folder, "models/voice")));
	assert.deepEqual(await readdir(join(folder, "models")), []);
	await speech.look();
	assert.equal(told.at(-1)?.phase, "missing");
	await speech.close();
});

it("goes on with a download where the connection broke", async () => {
	const { folder, told, speech } = await speechOf(file("/breaks", "models/voice", BREAKS));
	await speech.setUp();
	assert.equal(told.at(-1)?.phase, "ready");
	assert.equal(await readFile(join(folder, "models/voice"), "utf8"), BREAKS);
	await speech.close();
});
