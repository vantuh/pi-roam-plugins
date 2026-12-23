// The transcriber, a process of its own under the machine's own Node: Pi's Node refuses native modules signed by
// others, and transcribe-cpp is one. It answers JSON lines on stdin, one at a time:
//   { id, cmd: "load", model }                      -> { id }
//   { id, cmd: "transcribe", model, file, language } -> { id, text }
// `file` is raw 16 kHz mono 16-bit little-endian PCM, removed once read. A failure is `{ id, error }`. It ends with
// its stdin. The model stays loaded between requests; another path loads that one instead.

import { readFile, rm } from "node:fs/promises";
import { createInterface } from "node:readline";
import { TranscribeModel } from "transcribe-cpp";

let loaded;
let loadedPath;

async function model(path) {
	if (loaded !== undefined && loadedPath === path) return loaded;
	loaded?.dispose();
	loaded = undefined;
	loaded = await TranscribeModel.load(path);
	loadedPath = path;
	return loaded;
}

async function handle(request) {
	if (request.cmd === "load") {
		await model(request.model);
		return {};
	}
	if (request.cmd === "transcribe") {
		const pcm = await readFile(request.file);
		await rm(request.file, { force: true });
		const samples = new Float32Array(pcm.length >> 1);
		for (let at = 0; at < samples.length; at++) samples[at] = pcm.readInt16LE(at * 2) / 32768;
		const result = await (await model(request.model)).transcribe(
			samples,
			request.language === "auto" ? {} : { language: request.language },
		);
		return { text: result.text.trim() };
	}
	throw new Error(`unknown command ${request.cmd}`);
}

let queue = Promise.resolve();
createInterface({ input: process.stdin }).on("line", (line) => {
	queue = queue.then(async () => {
		let request;
		try {
			request = JSON.parse(line);
		} catch {
			return;
		}
		try {
			process.stdout.write(`${JSON.stringify({ id: request.id, ...(await handle(request)) })}\n`);
		} catch (error) {
			process.stdout.write(
				`${JSON.stringify({ id: request.id, error: error instanceof Error ? error.message : String(error) })}\n`,
			);
		}
	});
});
process.stdin.on("end", () => {
	void queue.then(() => {
		loaded?.dispose();
		process.exit(0);
	});
});
