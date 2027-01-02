// The process that turns speech into text (`transcriber.mjs`), run under the machine's own Node: Pi's Node loads no native
// module signed by others. It starts at the first dictation and keeps the model loaded until `IDLE_MS` pass without one.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pluginFile } from "@earendil-works/chord/plugins";
import { invalid } from "@earendil-works/pi-roam/v1";
import { findProgram } from "../limits/programs.ts";
import type { Language } from "./contract.ts";

/** The model goes after this long without a dictation (it holds about 900 MB with Metal). */
const IDLE_MS = 10 * 60_000;
/** What of the Pi's environment the transcriber gets: what a system needs, never the Pi's own secrets. */
const PASSED = /^(TMPDIR|HOME|PATH)$/;

type Pending = { readonly resolve: (value: Record<string, unknown>) => void; readonly reject: (error: Error) => void };

export class Transcriber {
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
