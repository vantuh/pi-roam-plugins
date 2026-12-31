// `Dictation {}` on the server, for the Pi's owners. A recording arrives in numbered parts, is joined in number order
// (refused past 32 MiB) and is transcribed whole by the transcriber (`transcriber.mjs`), a process under the machine's
// own Node: Pi's Node loads no native module signed by others. A page whose connection breaks loses its `Dictation`, so
// the recordings and the transcriber are the plugin's own: the page comes back, sends the parts that are missing and
// takes the words, transcribed once. The sound goes once it is words, the words and an unfinished recording ten minutes
// after they were last asked for. The transcriber starts at the first dictation and keeps the model loaded until ten
// minutes pass without one, then ends; the plugin's end ends it too.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pluginFile } from "@earendil-works/chord/plugins";
import { contribute, defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { AutoSend, ChosenModel, Dictation, type Language, RATE, SpokenLanguage } from "./contract.ts";
import { Models, modelPaths, serveModels } from "./models.ts";
import { dictationPlugin } from "./plugin.ts";
import { findProgram } from "./programs.ts";

/** A recording nobody asks for any more is dropped after this long. */
const STALE_MS = 10 * 60_000;
/** Past this, memory is the risk, not the model. */
const MAX_BYTES = 32 * 1024 * 1024;
/** Shorter than half a second is a tap, not a word. */
const MIN_BYTES = RATE;
/** The model goes after this long without a dictation (it holds about 900 MB with Metal). */
const IDLE_MS = 10 * 60_000;
/** What of the Pi's environment the transcriber gets: what a system needs, never the Pi's own secrets. */
const PASSED = /^(TMPDIR|HOME|PATH)$/;

export default defineFacet((host, self) => {
	self.contribute(Preferences, [SpokenLanguage, ChosenModel, AutoSend]);
	serveModels(host);
	const recordings = new Recordings();
	const transcriber = new Transcriber();
	contribute(host, dictationPlugin.id("recordings-held"), (self) => {
		self.open(
			async () => {},
			() => {
				recordings.close();
				transcriber.dispose();
			},
		);
	});
	host.serve(
		Dictation,
		(_params, _principal, _admitted, self) => {
			const models = self.get(Models, {});
			return {
				warm: async ({ model }) => {
					await transcriber.load(modelPath(model));
					return null;
				},
				missing: async ({ id, parts }) => ({ parts: recordings.missing(id, parts) }),
				audio: async ({ id, seq, pcm }) => {
					const bytes = Buffer.from(pcm, "base64");
					if (bytes.length === 0) throw invalid("args", "an empty part");
					recordings.add(id, seq, bytes);
					return null;
				},
				transcribe: async ({ id, parts, language, model }) => {
					// An Apply in the middle of the sending forgets what came before it.
					if (recordings.missing(id, parts).length > 0) throw invalid("args", "a part of it didn't arrive");
					const text = await recordings.words(id, async (pcm) => {
						if (pcm.length < MIN_BYTES) throw invalid("args", "too short to transcribe");
						const words = await transcriber.transcribe(pcm, modelPath(model), language);
						if (words === "") throw invalid("args", "no words were heard");
						return words;
					});
					return { text };
				},
				forget: async ({ id }) => {
					recordings.forget(id);
					return null;
				},
				models: self.derive([models.models], ([now]) => now),
				offers: self.derive([models.offers], ([now]) => now),
				look: (ctx) => models.look(ctx),
				download: ({ id }, ctx) => models.download({ id }, ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** The model to load: the person's while its file is there, else the first found. */
function modelPath(chosen: string | null | undefined): string {
	const paths = modelPaths();
	const path = paths.find((each) => each === chosen) ?? paths[0];
	if (path === undefined)
		throw invalid(
			"args",
			"no speech model on this machine. Download one in Your settings → Preferences → Dictation.",
		);
	return path;
}

type Recording = {
	readonly parts: Map<number, Buffer>;
	/** What was heard in it, or is being heard: a page that asks again gets the same. */
	words?: Promise<string>;
	timer?: ReturnType<typeof setTimeout>;
};

/** The recordings on their way to words, and the words on their way back. */
class Recordings {
	readonly #kept = new Map<string, Recording>();

	/** Which of its `count` parts recording `id` still needs. */
	missing(id: string, count: number): number[] {
		const { parts, words } = this.#touch(id);
		return words !== undefined ? [] : Array.from({ length: count }, (_, seq) => seq).filter((seq) => !parts.has(seq));
	}

	add(id: string, seq: number, pcm: Buffer): void {
		const { parts, words } = this.#touch(id);
		if (words !== undefined) return;
		parts.set(seq, pcm);
		if ([...parts.values()].reduce((sum, part) => sum + part.length, 0) <= MAX_BYTES) return;
		this.forget(id);
		throw invalid("args", "that recording is too long");
	}

	/** Recording `id` in words, heard once by `hear`; one that failed keeps its sound, to be heard again. */
	words(id: string, hear: (pcm: Buffer) => Promise<string>): Promise<string> {
		const recording = this.#touch(id);
		const { parts } = recording;
		const heard = async () => {
			try {
				const words = await hear(Buffer.concat([...parts].sort(([a], [b]) => a - b).map(([, part]) => part)));
				parts.clear();
				return words;
			} catch (error) {
				recording.words = undefined;
				throw error;
			} finally {
				// Hearing a long one takes its time: the ten minutes begin when it is done.
				if (this.#kept.has(id)) this.#touch(id);
			}
		};
		recording.words ??= heard();
		return recording.words;
	}

	forget(id: string): void {
		clearTimeout(this.#kept.get(id)?.timer);
		this.#kept.delete(id);
	}

	close(): void {
		for (const id of [...this.#kept.keys()]) this.forget(id);
	}

	#touch(id: string): Recording {
		const recording: Recording = this.#kept.get(id) ?? { parts: new Map() };
		this.#kept.set(id, recording);
		clearTimeout(recording.timer);
		recording.timer = setTimeout(() => this.forget(id), STALE_MS);
		recording.timer.unref();
		return recording;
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
		try {
			await writeFile(file, pcm, { mode: 0o600 });
			const answer = await this.#ask({ cmd: "transcribe", model, file, language });
			return typeof answer.text === "string" ? answer.text : "";
		} finally {
			// The transcriber removes it, unless it never came to it.
			await rm(file, { force: true });
		}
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
			throw invalid("args", error instanceof Error ? error.message : String(error));
		} finally {
			this.#pending.delete(id);
			this.#rest();
		}
	}

	async #started(): Promise<ChildProcessWithoutNullStreams> {
		if (this.#gone) throw invalid("args", "turned off");
		if (this.#child !== undefined) return this.#child;
		const node = await findProgram("node");
		if (node === undefined) throw invalid("args", "no Node on this machine to run the transcriber");
		if (this.#child !== undefined) return this.#child;
		const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => PASSED.test(name)));
		const child = spawn(node, [pluginFile("transcriber.mjs")], { env, stdio: ["pipe", "pipe", "pipe"] });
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
