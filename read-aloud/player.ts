// The page's one reading: its pieces are said a few ahead and played one after the other. A new reading ends the one
// before. After Ultimate's `aloud` (`speech.ts`), over whole WAVs instead of voice mode's room.

import type { Piece } from "./pieces.ts";

/** How many pieces are asked for ahead of the one that plays. */
const AHEAD = 2;
/** The pause between two pieces, as long as the speech server's own between two sentences. */
const GAP_S = 0.25;

/** `piece` said, as a WAV; ends early with `signal`. */
export type Say = (piece: Piece, signal: AbortSignal) => Promise<Uint8Array>;

type Reading = { readonly by: object; sounds: boolean; readonly end: () => void };

let current: Reading | undefined;
const watchers = new Set<() => void>();
const changed = () => {
	for (const watcher of watchers) watcher();
};

export const watchPlayer = (watcher: () => void) => {
	watchers.add(watcher);
	return () => void watchers.delete(watcher);
};

/** What `by`'s reading does: `loading` until its first sound. */
export const readingOf = (by: object): "loading" | "playing" | undefined =>
	current?.by !== by ? undefined : current.sounds ? "playing" : "loading";

export function stop(by: object): void {
	if (current?.by === by) current.end();
}

/** Reads `pieces` for `by`. Call it in a press: a browser lets sound play only after one. */
export function read(by: object, pieces: readonly Piece[], say: Say, failed: (why: string) => void): void {
	current?.end();
	const audio = new AudioContext();
	void audio.resume();
	const over = new AbortController();
	const end = () => {
		if (over.signal.aborted) return;
		over.abort();
		void audio.close();
		if (current === mine) current = undefined;
		changed();
	};
	const mine: Reading = { by, sounds: false, end };
	current = mine;
	changed();

	const play = async () => {
		const said = new Map<number, Promise<AudioBuffer>>();
		const ask = (at: number) => {
			const piece = pieces[at];
			if (piece === undefined || said.has(at)) return;
			const sound = say(piece, over.signal).then((wav) => audio.decodeAudioData(wav.slice().buffer));
			// Awaited at its turn; a reading ended before that lets it fail unheard.
			sound.catch(() => {});
			said.set(at, sound);
		};
		for (let at = 0; at < pieces.length; at++) {
			for (let next = at; next <= at + AHEAD; next++) ask(next);
			const sound = await said.get(at)!;
			said.delete(at);
			if (over.signal.aborted) return;
			if (!mine.sounds) {
				mine.sounds = true;
				changed();
			}
			await new Promise<void>((resolve) => {
				const source = audio.createBufferSource();
				source.buffer = sound;
				source.connect(audio.destination);
				source.onended = () => resolve();
				source.start(audio.currentTime + (at === 0 ? 0 : GAP_S));
			});
		}
	};
	play().then(end, (error: unknown) => {
		if (over.signal.aborted) return;
		end();
		failed(error instanceof Error ? error.message : String(error));
	});
}
