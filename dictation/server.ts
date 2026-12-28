// `Dictation {}` on the server, for the Pi's owners. A recording arrives in numbered parts, is joined in number order
// (refused past 32 MiB; an unfinished one older than ten minutes is dropped when another part arrives) and is
// transcribed whole by the transcriber (`transcriber.mjs`), a process under the machine's own Node: Pi's Node loads no
// native module signed by others. The transcriber starts at the first dictation and keeps the model loaded until ten
// minutes pass without one, then ends; the object's end ends it too.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { pluginFile } from "@earendil-works/chord/plugins";
import { defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { AutoSend, ChosenModel, Dictation, type Language, type ModelChoice, RATE, SpokenLanguage } from "./contract.ts";
import { findProgram } from "./programs.ts";

/** A take nobody finishes is dropped after this long. */
const STALE_MS = 10 * 60_000;
/** Past this, memory is the risk, not the model. */
const MAX_BYTES = 32 * 1024 * 1024;
/** Shorter than half a second is a tap, not a word. */
const MIN_BYTES = RATE;
/** The model goes after this long without a dictation (it holds about 900 MB with Metal). */
const IDLE_MS = 10 * 60_000;
/** Where Handy keeps the GGUFs it downloaded. */
const HUB = join(homedir(), ".cache", "huggingface", "hub");
/** The Handy families offered, by the prefix Handy's cache gives their repositories. */
const REPOS = ["whisper-", "parakeet-"].map((family) => `models--handy-computer--${family}`);

export default defineFacet((host, self) => {
	self.contribute(Preferences, [SpokenLanguage, ChosenModel, AutoSend]);
	host.serve(
		Dictation,
		(_params, _principal, _admitted, self) => {
			const parts = new Parts();
			const transcriber = self.open(
				async () => new Transcriber(),
				(value) => value.dispose(),
			);
			return {
				warm: async ({ model }) => {
					await transcriber.value.load(modelPath(model));
					return null;
				},
				audio: async ({ id, seq, pcm }) => {
					const bytes = Buffer.from(pcm, "base64");
					if (bytes.length === 0) throw invalid("args", "dictation: an empty part");
					return { bytes: parts.add(id, seq, bytes, Date.now()) };
				},
				transcribe: async ({ id, language, model }) => {
					const pcm = parts.take(id);
					if (pcm === undefined) throw invalid("args", "dictation: that recording is gone; record it again");
					if (pcm.length < MIN_BYTES) throw invalid("args", "dictation: too short to transcribe");
					return { text: await transcriber.value.transcribe(pcm, modelPath(model), language) };
				},
				models: async () => models(),
			};
		},
		{ admit: admitOwner },
	);
});

/** The model to load: the person's, else the first found. */
function modelPath(chosen: string | null | undefined): string {
	const path = chosen ?? candidates()[0];
	if (path === undefined)
		throw invalid(
			"args",
			"dictation: no Handy whisper or parakeet GGUF under ~/.cache/huggingface/hub. Download one with Handy.",
		);
	if (!candidates().includes(path)) throw invalid("args", `dictation: no model at ${path}`);
	return path;
}

/** The names in a folder; none where it isn't there. */
function names(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

/** Every whisper or parakeet GGUF Handy downloaded: the Q8_0 large-v3-turbo first, the rest of the turbos, then others. */
function candidates(): string[] {
	const found: string[] = [];
	for (const repo of names(HUB).filter((name) => REPOS.some((prefix) => name.startsWith(prefix)))) {
		const snapshots = join(HUB, repo, "snapshots");
		for (const revision of names(snapshots)) {
			const dir = join(snapshots, revision);
			for (const file of names(dir)) if (file.endsWith(".gguf")) found.push(join(dir, file));
		}
	}
	const turbo = found.filter((path) => path.includes("large-v3-turbo"));
	const best = turbo.find((path) => path.includes("Q8_0"));
	return [
		...(best === undefined ? [] : [best]),
		...turbo.filter((path) => path !== best),
		...found.filter((path) => !path.includes("large-v3-turbo")),
	];
}

function models(): ModelChoice[] {
	return candidates().flatMap((path) => {
		try {
			return [{ path, name: basename(path), megabytes: Math.round(statSync(path).size / (1024 * 1024)) }];
		} catch {
			return [];
		}
	});
}

/** The parts of the recordings in flight. */
class Parts {
	readonly #recordings = new Map<string, { chunks: Map<number, Buffer>; bytes: number; at: number }>();

	/** Keeps one part and answers the recording's size; a recording past the cap is dropped. */
	add(id: string, seq: number, pcm: Buffer, now: number): number {
		for (const [each, recording] of this.#recordings)
			if (now - recording.at > STALE_MS) this.#recordings.delete(each);
		const found = this.#recordings.get(id) ?? { chunks: new Map<number, Buffer>(), bytes: 0, at: now };
		found.bytes += pcm.length - (found.chunks.get(seq)?.length ?? 0);
		found.chunks.set(seq, pcm);
		found.at = now;
		if (found.bytes > MAX_BYTES) {
			this.#recordings.delete(id);
			throw invalid("args", "dictation: that recording is too long");
		}
		this.#recordings.set(id, found);
		return found.bytes;
	}

	/** The whole recording in part order, forgotten afterwards. */
	take(id: string): Buffer | undefined {
		const found = this.#recordings.get(id);
		this.#recordings.delete(id);
		if (found === undefined) return undefined;
		return Buffer.concat([...found.chunks.entries()].sort(([a], [b]) => a - b).map(([, part]) => part));
	}
}

type Pending = { readonly resolve: (value: Record<string, unknown>) => void; readonly reject: (error: Error) => void };

/** The transcriber process: started at the first request, ended after `IDLE_MS` without one. */
class Transcriber {
	#child: ChildProcessWithoutNullStreams | undefined;
	readonly #pending = new Map<string, Pending>();
	#idle: ReturnType<typeof setTimeout> | undefined;
	#gone = false;

	async load(model: string): Promise<void> {
		await this.#ask({ cmd: "load", model });
	}

	async transcribe(pcm: Buffer, model: string, language: Language): Promise<string> {
		const file = join(tmpdir(), `vantuh-dictation-${randomUUID()}.pcm`);
		await writeFile(file, pcm, { mode: 0o600 });
		const answer = await this.#ask({ cmd: "transcribe", model, file, language });
		return typeof answer.text === "string" ? answer.text : "";
	}

	dispose(): void {
		this.#gone = true;
		clearTimeout(this.#idle);
		this.#child?.stdin.end();
		this.#child = undefined;
	}

	async #ask(request: Record<string, unknown>): Promise<Record<string, unknown>> {
		const child = await this.#started();
		clearTimeout(this.#idle);
		const id = randomUUID();
		try {
			return await new Promise<Record<string, unknown>>((resolve, reject) => {
				this.#pending.set(id, { resolve, reject });
				child.stdin.write(`${JSON.stringify({ id, ...request })}\n`);
			});
		} catch (error) {
			throw invalid("args", `dictation: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			this.#pending.delete(id);
			this.#rest();
		}
	}

	async #started(): Promise<ChildProcessWithoutNullStreams> {
		if (this.#gone) throw invalid("args", "dictation: turned off");
		if (this.#child !== undefined) return this.#child;
		const node = await findProgram("node");
		if (node === undefined) throw invalid("args", "dictation: no Node on this machine to run the transcriber");
		if (this.#child !== undefined) return this.#child;
		const child = spawn(node, [pluginFile("transcriber.mjs")], { stdio: ["pipe", "pipe", "pipe"] });
		this.#child = child;
		let errors = "";
		child.stderr.on("data", (chunk: Buffer) => {
			errors = (errors + chunk.toString("utf8")).slice(-2000);
		});
		createInterface({ input: child.stdout }).on("line", (line) => {
			let answer: Record<string, unknown>;
			try {
				answer = JSON.parse(line) as Record<string, unknown>;
			} catch {
				return;
			}
			const pending = typeof answer.id === "string" ? this.#pending.get(answer.id) : undefined;
			if (pending === undefined) return;
			if (typeof answer.error === "string") pending.reject(new Error(answer.error));
			else pending.resolve(answer);
		});
		const ended = (why: string) => {
			if (this.#child === child) this.#child = undefined;
			for (const pending of this.#pending.values()) pending.reject(new Error(why));
			this.#pending.clear();
		};
		child.on("error", (error) => ended(`the transcriber didn't start: ${error.message}`));
		child.on("exit", (code) =>
			ended(
				`the transcriber ended (${String(code)})${errors.trim() === "" ? "" : `: ${errors.trim().split("\n").at(-1)}`}`,
			),
		);
		return child;
	}

	#rest(): void {
		clearTimeout(this.#idle);
		this.#idle = setTimeout(() => {
			this.#child?.stdin.end();
			this.#child = undefined;
		}, IDLE_MS);
		this.#idle.unref?.();
	}
}
