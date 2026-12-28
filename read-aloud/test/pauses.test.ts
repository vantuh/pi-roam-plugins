// Which silence is cut from what the voices say.

import assert from "node:assert/strict";
import { it } from "node:test";
import { shortenPauses } from "../pauses.ts";

const RATE = 1000;

/** A WAV as `pi-speech` writes it, of stretches of a loudness and their length in ms. */
function wavOf(...stretches: readonly (readonly [loudness: number, ms: number])[]): Uint8Array {
	const samples = stretches.flatMap(([loudness, ms]) => Array<number>(ms).fill(loudness));
	const wav = Buffer.alloc(44 + samples.length * 2);
	wav.write("RIFF");
	wav.writeUInt32LE(36 + samples.length * 2, 4);
	wav.writeUInt32LE(RATE, 24);
	wav.write("data", 36);
	wav.writeUInt32LE(samples.length * 2, 40);
	for (const [at, sample] of samples.entries()) wav.writeInt16LE(sample, 44 + at * 2);
	return wav;
}

it("shortens the silence between sentences and at both ends, and leaves the words and a comma's pause", () => {
	const said = wavOf([0, 500], [5000, 800], [10, 200], [6000, 400], [0, 1300], [7000, 700], [0, 600]);
	const heard = wavOf([0, 60], [5000, 800], [10, 200], [6000, 400], [0, 350], [7000, 700], [0, 350]);
	assert.deepEqual(Buffer.from(shortenPauses(said)), Buffer.from(heard));
});

it("keeps what has no long silence as it is", () => {
	const said = wavOf([0, 50], [5000, 805], [0, 100]);
	assert.deepEqual(Buffer.from(shortenPauses(said)), Buffer.from(said));
});
