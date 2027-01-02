// The recordings on their way to words, and the words on their way back. Each arrives in numbered parts and is heard once,
// whole; asked again, its words are the same. The sound goes once it is words, the words and an unfinished recording ten
// minutes after they were last asked for.

import { invalid } from "@earendil-works/pi-roam/v1";

/** A recording nobody asks for any more is dropped after this long. */
const STALE_MS = 10 * 60_000;
/** Past this, memory is the risk, not the model. */
const MAX_BYTES = 32 * 1024 * 1024;

type Recording = {
	readonly parts: Map<number, Buffer>;
	/** What was heard in it, or is being heard: a page that asks again gets the same. */
	words?: Promise<string>;
	timer?: ReturnType<typeof setTimeout>;
};

export class Recordings {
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
