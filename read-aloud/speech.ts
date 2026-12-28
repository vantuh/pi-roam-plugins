// The voices on this machine: their files, downloaded once, and `pi-speech`, the server that says a text with them. It
// listens on 127.0.0.1 alone, on a free port, with a token made for each start; it starts at the first text and ends
// after `IDLE_MS` without one, with the plugin, or with the Pi (its input closes). The start, the environment and the
// checks are pi-roam-voice's (`own-process.ts`).

import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SpokenLanguage, VoiceName, VoiceStatus } from "./contract.ts";
import { type Download, UNUSED_RECOGNIZER } from "./files.ts";

const START_MS = 30_000;
/** A piece takes well under a second; the first one also loads the voices. */
const SAY_MS = 60_000;
/** The voices hold about 280 MB while they are loaded. */
const IDLE_MS = 10 * 60_000;
/** A download that brings nothing for this long is given up. */
const STALLED_MS = 60_000;

/** What of the Pi's environment the server gets: what a system needs, never the Pi's own secrets. */
const PASSED = /^(TMPDIR|HOME)$/;

export type Saying = {
	readonly text: string;
	readonly language: SpokenLanguage;
	readonly voice: VoiceName;
	readonly speed: number;
};

type Running = { readonly child: ChildProcess; readonly url: string; readonly token: string };

export class Speech {
	readonly #folder: string;
	/** The speech server's file, first; then the voices'. None: no server for this system. */
	readonly #files: readonly Download[];
	readonly #tell: (status: VoiceStatus) => void;
	#download: Promise<void> | undefined;
	readonly #closing = new AbortController();
	#running: Promise<Running> | undefined;
	#idle: ReturnType<typeof setTimeout> | undefined;

	constructor(
		folder: string,
		server: Download | undefined,
		voices: readonly Download[],
		tell: (status: VoiceStatus) => void,
	) {
		this.#folder = folder;
		this.#files = server === undefined ? [] : [server, ...voices];
		this.#tell = tell;
	}

	/** Says whether everything is here. Only files that were checked have their name, so the length tells. */
	async look(): Promise<void> {
		if (this.#files.length === 0) return this.#say("unsupported");
		this.#say((await this.#missing()).length === 0 ? "ready" : "missing");
	}

	/** Downloads what is missing; one already going on goes on. */
	setUp(): Promise<void> {
		this.#download ??= this.#fetchAll()
			.catch((error: unknown) => {
				if (!this.#closing.signal.aborted) this.#say("failed", 0, reasonOf(error));
			})
			.finally(() => {
				this.#download = undefined;
			});
		return this.#download;
	}

	/** `saying` as a WAV. */
	async say(saying: Saying, signal?: AbortSignal): Promise<Uint8Array> {
		clearTimeout(this.#idle);
		try {
			const { url, token } = await this.#server();
			const within = [this.#closing.signal, AbortSignal.timeout(SAY_MS), ...(signal === undefined ? [] : [signal])];
			const reply = await fetch(`${url}/speak`, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
				body: JSON.stringify({ ...saying, voice: `supertonic-${saying.voice}` }),
				signal: AbortSignal.any(within),
			});
			if (!reply.ok) throw new Error(`the speech server answered ${reply.status}: ${await reply.text()}`);
			return new Uint8Array(await reply.arrayBuffer());
		} finally {
			this.#rest();
		}
	}

	async close(): Promise<void> {
		this.#closing.abort();
		this.#end();
		await this.#download;
	}

	#say(phase: VoiceStatus["phase"], percent = 0, problem: string | null = null): void {
		this.#tell({ phase, percent, problem });
	}

	async #missing(): Promise<Download[]> {
		const there = await Promise.all(
			this.#files.map(({ path, size }) =>
				stat(join(this.#folder, path)).then(
					(found) => found.size === size,
					() => false,
				),
			),
		);
		return this.#files.filter((_, at) => !there[at]);
	}

	async #fetchAll(): Promise<void> {
		const missing = await this.#missing();
		const total = missing.reduce((sum, { size }) => sum + size, 0);
		let done = 0;
		let told = -1;
		const progress = (bytes: number) => {
			done += bytes;
			const percent = Math.floor((100 * done) / total);
			if (percent !== told) this.#say("downloading", percent);
			told = percent;
		};
		this.#say("downloading");
		for (const file of missing) await fetchFile(file, this.#folder, progress, this.#closing.signal);
		this.#say("ready");
	}

	/** The server, started if it isn't running. */
	#server(): Promise<Running> {
		this.#running ??= this.#start().catch((error: unknown) => {
			this.#running = undefined;
			throw error;
		});
		return this.#running;
	}

	async #start(): Promise<Running> {
		const [server] = this.#files;
		if (server === undefined || (await this.#missing()).length > 0) throw new Error("the voices are not downloaded");
		await standIn(join(this.#folder, UNUSED_RECOGNIZER.path), UNUSED_RECOGNIZER.size);
		this.#closing.signal.throwIfAborted();
		const token = randomBytes(32).toString("hex");
		const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => PASSED.test(name)));
		const child = spawn(
			join(this.#folder, server.path),
			["serve", "--with-parent", "--data", join(this.#folder, "models")],
			{ env: { ...env, VOICE_TOKEN: token, HOST: "127.0.0.1", PORT: "0" }, stdio: ["pipe", "pipe", "pipe"] },
		);
		// A write to a process that is gone fails here, not as an uncaught error.
		child.stdin.on("error", () => {});
		let last = "";
		createInterface({ input: child.stderr }).on("line", (line) => {
			last = line;
		});
		const gone = new Promise<never>((_, reject) => {
			const over = (why: string) => {
				this.#running = undefined;
				reject(new Error(`the speech server ended: ${last || why}`));
			};
			child.once("error", (error) => over(error.message));
			child.once("exit", (code, signal) => over(`exit ${code ?? signal}`));
		});
		gone.catch(() => {});
		let late: ReturnType<typeof setTimeout> | undefined;
		try {
			const port = await Promise.race([
				gone,
				portOf(child),
				new Promise<never>((_, reject) => {
					late = setTimeout(() => reject(new Error("the speech server did not start")), START_MS);
				}),
				aborted(this.#closing.signal),
			]);
			return { child, url: `http://127.0.0.1:${port}`, token };
		} catch (error) {
			child.kill("SIGKILL");
			throw error;
		} finally {
			clearTimeout(late);
		}
	}

	#rest(): void {
		clearTimeout(this.#idle);
		if (this.#closing.signal.aborted) return;
		this.#idle = setTimeout(() => this.#end(), IDLE_MS);
		this.#idle.unref();
	}

	/** Ends the server: its input closed, as the Pi's own end does. */
	#end(): void {
		clearTimeout(this.#idle);
		const running = this.#running;
		this.#running = undefined;
		running?.then(
			({ child }) => child.stdin?.end(),
			() => {},
		);
	}
}

/** Downloads `file` below `folder`, whole and checked or not at all; `progress` gets the bytes as they come. */
export async function fetchFile(
	{ path, url, size, sha256 }: Download,
	folder: string,
	progress: (bytes: number) => void,
	signal: AbortSignal,
): Promise<void> {
	const target = join(folder, path);
	const part = `${target}.part`;
	await mkdir(dirname(target), { recursive: true });
	const stalled = new AbortController();
	const stall = () => stalled.abort(new Error("nothing came for a minute"));
	let timer = setTimeout(stall, STALLED_MS);
	try {
		const reply = await fetch(url, { signal: AbortSignal.any([signal, stalled.signal]) });
		if (!reply.ok || reply.body === null) throw new Error(`the server answered ${reply.status}`);
		const hash = createHash("sha256");
		let done = 0;
		await pipeline(
			Readable.fromWeb(reply.body as Parameters<typeof Readable.fromWeb>[0]),
			async function* (chunks: AsyncIterable<Uint8Array>) {
				for await (const chunk of chunks) {
					clearTimeout(timer);
					timer = setTimeout(stall, STALLED_MS);
					done += chunk.byteLength;
					if (done > size) throw new Error("it is longer than expected");
					hash.update(chunk);
					progress(chunk.byteLength);
					yield chunk;
				}
			},
			createWriteStream(part, { mode: path.startsWith("bin/") ? 0o755 : 0o644 }),
		);
		if (done !== size || hash.digest("hex") !== sha256) throw new Error("it isn't the file expected");
		await rename(part, target);
	} catch (error) {
		throw new Error(`downloading ${url.slice(url.lastIndexOf("/") + 1)}: ${reasonOf(error)}`, { cause: error });
	} finally {
		clearTimeout(timer);
		await rm(part, { force: true });
	}
}

/** An empty file of `size` at `path`, which takes no room on the disk. */
async function standIn(path: string, size: number): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const file = await open(path, "a");
	try {
		await file.truncate(size);
	} finally {
		await file.close();
	}
}

/** The port the server says it listens on, its first line. */
function portOf(child: ChildProcess): Promise<number> {
	return new Promise((resolve, reject) => {
		createInterface({ input: child.stdout! }).once("line", (line) => {
			try {
				const port = (JSON.parse(line) as { listening?: unknown }).listening;
				if (typeof port !== "number") throw new Error();
				resolve(port);
			} catch {
				reject(new Error(`the speech server said ${JSON.stringify(line.slice(0, 200))}`));
			}
		});
	});
}

const aborted = (signal: AbortSignal): Promise<never> =>
	new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));

/** Why it failed, in a line: Node puts a connection's reason in the cause. */
function reasonOf(error: unknown): string {
	if (!(error instanceof Error)) return String(error);
	const cause = error.message === "fetch failed" && error.cause instanceof Error ? error.cause.message : "";
	return cause === "" ? error.message : `${error.message}: ${cause}`;
}
