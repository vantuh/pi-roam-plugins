// The page's one reading: its pieces are said a few ahead and played one after the other. A new reading ends the one
// before. After Ultimate's `aloud` (`speech.ts`), over whole WAVs instead of voice mode's room.
//
// The speed is the browser's, not the voices': asked to speak faster, Supertonic leaves words out (at 1.3 a third of short
// sentences lost one, at 1.5 three of four).

import { shortenPauses } from "./pauses.ts";
import type { Piece } from "./pieces.ts";

/** How many pieces are asked for ahead of the one that plays. */
const AHEAD = 2;

/** `piece` said, as a WAV; ends early with `signal`. */
export type Say = (piece: Piece, signal: AbortSignal) => Promise<Uint8Array>;

/**
 * The page may not play from its own memory: it was loaded before the plugin, whose permission for it (`server.ts`) a page
 * gets only as it loads.
 */
export class Blocked extends Error {}

type Reading = { readonly by: object; readonly audio: HTMLAudioElement; sounds: boolean; readonly end: () => void };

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

/** Has what is being read go on at `speed`, with the voice's own pitch. */
export function setSpeed(speed: number): void {
	if (current === undefined) return;
	// The default one is what each next piece starts with.
	current.audio.defaultPlaybackRate = speed;
	current.audio.playbackRate = speed;
}

/** Reads `pieces` for `by` at `speed`. Call it in a press: a browser lets sound play only after one. */
export function read(
	by: object,
	pieces: readonly Piece[],
	speed: number,
	say: Say,
	failed: (error: unknown) => void,
): void {
	current?.end();
	const audio = new Audio();
	const over = new AbortController();
	const end = () => {
		if (over.signal.aborted) return;
		over.abort();
		audio.pause();
		audio.removeAttribute("src");
		if (current === mine) current = undefined;
		changed();
	};
	const mine: Reading = { by, audio, sounds: false, end };
	current = mine;
	setSpeed(speed);
	changed();
	// iOS lets this element play later only if it played in the press, before the first piece is here.
	const silence = play(audio, SILENCE, over.signal).catch(() => {});

	const readAll = async () => {
		const said = new Map<number, Promise<Uint8Array>>();
		const ask = (at: number) => {
			const piece = pieces[at];
			if (piece === undefined || said.has(at)) return;
			const wav = say(piece, over.signal).then(shortenPauses);
			// Awaited at its turn; a reading ended before that lets it fail unheard.
			wav.catch(() => {});
			said.set(at, wav);
		};
		for (let at = 0; at < pieces.length; at++) {
			for (let next = at; next <= at + AHEAD; next++) ask(next);
			const wav = await said.get(at)!;
			said.delete(at);
			await silence;
			if (over.signal.aborted) return;
			if (!mine.sounds) {
				mine.sounds = true;
				changed();
			}
			await play(audio, wav, over.signal);
		}
	};
	readAll().then(end, (error: unknown) => {
		if (over.signal.aborted) return;
		end();
		failed(error);
	});
}

/** Plays `wav` in `audio` to its end, or until `signal`. */
async function play(audio: HTMLAudioElement, wav: Uint8Array, signal: AbortSignal): Promise<void> {
	const url = URL.createObjectURL(new Blob([wav.slice()], { type: "audio/wav" }));
	const heard = new AbortController();
	try {
		await new Promise<void>((resolve, reject) => {
			const { signal: listening } = heard;
			audio.addEventListener("ended", () => resolve(), { signal: listening });
			// Every browser plays a WAV: one it calls unsupported is one it wasn't let load.
			audio.addEventListener("error", () => reject(new Blocked()), { signal: listening });
			signal.addEventListener("abort", () => resolve(), { signal: listening });
			audio.src = url;
			audio
				.play()
				.catch((error: unknown) =>
					reject(error instanceof DOMException && error.name === "NotSupportedError" ? new Blocked() : error),
				);
		});
	} finally {
		heard.abort();
		URL.revokeObjectURL(url);
	}
}

/** A WAV of 10 ms without a sound: 16-bit mono at 8 kHz. */
const SILENCE = (() => {
	const data = 160;
	const view = new DataView(new ArrayBuffer(44 + data));
	const text = (at: number, words: string) => {
		for (let index = 0; index < words.length; index++) view.setUint8(at + index, words.charCodeAt(index));
	};
	text(0, "RIFF");
	view.setUint32(4, 36 + data, true);
	text(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 8000, true);
	view.setUint32(28, 16_000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	text(36, "data");
	view.setUint32(40, data, true);
	return new Uint8Array(view.buffer);
})();
