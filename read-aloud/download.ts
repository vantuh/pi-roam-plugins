// A file downloaded once and used only when it is the one expected. Used by `../dictation` too, by relative path.

import { createHash } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** A download that brings nothing for this long is given up. */
const STALLED_MS = 60_000;
/** How often a broken connection is made again when nothing came since the last, and the wait before the first. */
const RETRIES = 4;
const RETRY_MS = 1_000;

/** A file to download: its place below a folder, where from, its length and its content's sha256 in hex. */
export type Download = {
	readonly path: string;
	readonly url: string;
	readonly size: number;
	readonly sha256: string;
};

/** What another try wouldn't change: the file isn't there, or isn't the one expected. */
class Final extends Error {}

/**
 * Downloads `file` below `folder`, whole and checked or not at all; `progress` gets the bytes as they come. A connection
 * that breaks is made again and goes on where it stopped, until `RETRIES` in a row brought nothing.
 */
export async function fetchFile(
	{ path, url, size, sha256 }: Download,
	folder: string,
	progress: (bytes: number) => void,
	signal: AbortSignal,
): Promise<void> {
	const target = join(folder, path);
	const part = `${target}.part`;
	await mkdir(dirname(target), { recursive: true });
	const file = await open(part, "w", path.startsWith("bin/") ? 0o755 : 0o644);
	const hash = createHash("sha256");
	let done = 0;

	const fetchRest = async () => {
		const stalled = new AbortController();
		const stall = () => stalled.abort(new Error("nothing came for a minute"));
		let timer = setTimeout(stall, STALLED_MS);
		try {
			const reply = await fetch(url, {
				headers: done === 0 ? {} : { Range: `bytes=${done}-` },
				signal: AbortSignal.any([signal, stalled.signal]),
			});
			if (reply.status >= 400 && reply.status < 500) throw new Final(`the server answered ${reply.status}`);
			if (reply.status !== (done === 0 ? 200 : 206) || reply.body === null)
				throw new Error(`the server answered ${reply.status}`);
			for await (const chunk of reply.body) {
				clearTimeout(timer);
				timer = setTimeout(stall, STALLED_MS);
				if (done + chunk.byteLength > size) throw new Final("it is longer than expected");
				await file.writeFile(chunk);
				hash.update(chunk);
				done += chunk.byteLength;
				progress(chunk.byteLength);
			}
			if (done < size) throw new Error("the connection ended early");
		} finally {
			clearTimeout(timer);
		}
	};

	try {
		for (let failures = 0; done < size; ) {
			const before = done;
			try {
				await fetchRest();
			} catch (error) {
				failures = done > before ? 1 : failures + 1;
				if (signal.aborted || error instanceof Final || failures > RETRIES) throw error;
				await delay(failures * RETRY_MS, undefined, { signal });
			}
		}
		if (hash.digest("hex") !== sha256) throw new Final("it isn't the file expected");
		await file.close();
		await rename(part, target);
	} catch (error) {
		throw new Error(`downloading ${url.slice(url.lastIndexOf("/") + 1)}: ${reasonOf(error)}`, { cause: error });
	} finally {
		await file.close();
		await rm(part, { force: true });
	}
}

/** Why it failed, in a line: Node puts a connection's reason in the cause. */
export function reasonOf(error: unknown): string {
	if (!(error instanceof Error)) return String(error);
	const cause = error.message === "fetch failed" && error.cause instanceof Error ? error.cause.message : "";
	return cause === "" ? error.message : `${error.message}: ${cause}`;
}
