// The attachments' bytes on disk, beside the Pi's stores and not in them: `<data directory>/vantuh.kanban/attachments/
// <board>/<attachment>`, a file per attachment named by its id (never by the person's name of it). The rows say which
// files there are: the store reaches a file only through its row, and `sweep` removes those that have none.

import { mkdir, open, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { type BoardId, PIECE_BYTES_MAX } from "./contract.ts";
import { kanbanPlugin } from "./plugin.ts";

/** The files of every board under `dataDir`, the Pi's data directory (private to its user). */
export class AttachmentFiles {
	readonly #root: string;

	constructor(dataDir: string) {
		this.#root = join(dataDir, kanbanPlugin.name, "attachments");
	}

	/** Writes `bytes` at `offset`, on the disk once it resolves; the same ones again change nothing. */
	async write(board: BoardId, attachment: string, offset: number, bytes: Uint8Array): Promise<void> {
		await mkdir(join(this.#root, board), { recursive: true, mode: 0o700 });
		const file = await open(join(this.#root, board, attachment), offset === 0 ? "w" : "r+", 0o600);
		try {
			await file.writev([bytes], offset);
			await file.sync();
		} finally {
			await file.close();
		}
	}

	/** At most `PIECE_BYTES_MAX` bytes from `offset`; `undefined` when the file is gone or ends before it. */
	async read(board: BoardId, attachment: string, offset: number): Promise<Uint8Array | undefined> {
		const file = await open(join(this.#root, board, attachment)).catch(unlessMissing);
		if (file === undefined) return undefined;
		try {
			const { buffer, bytesRead } = await file.read(new Uint8Array(PIECE_BYTES_MAX), 0, PIECE_BYTES_MAX, offset);
			return bytesRead === 0 ? undefined : buffer.subarray(0, bytesRead);
		} finally {
			await file.close();
		}
	}

	/**
	 * Removes `board`'s files that `kept` does not name. The folder is read before `kept` is asked: a file it had then
	 * has its row by then, as a row is made before its file.
	 */
	async sweep(board: BoardId, kept: () => Promise<ReadonlySet<string>>): Promise<void> {
		const folder = join(this.#root, board);
		const names = await readdir(folder).catch(unlessMissing);
		if (names === undefined) return;
		const rows = await kept();
		for (const name of names) if (!rows.has(name)) await rm(join(folder, name), { force: true });
	}
}

/** `undefined` for a file that is not there; any other failure stands. */
function unlessMissing(error: NodeJS.ErrnoException): undefined {
	if (error.code !== "ENOENT") throw error;
}
