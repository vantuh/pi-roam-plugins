// The silence in what `pi-speech` says, made shorter. Supertonic leaves 1 to 1.5 seconds of it between two sentences and
// about half a second at either end, where a comma takes 0.15 to 0.4: a listener takes that for waiting.

/** The longest silence left, at the voices' own pace: halved at a speed of 2, as the words are. */
const LONGEST_MS = 350;
/** What stays before the first word, for a soft start. */
const START_MS = 60;
/** A stretch this short is silent when nothing in it is louder than `QUIET`, of 32768. */
const STEP_MS = 10;
const QUIET = 300;

/** A WAV's header as `pi-speech` writes it; 16-bit mono samples follow. */
const HEADER = 44;

/** `wav` (`pi-speech`'s) with every silence cut to `LONGEST_MS`, the one before the first word to `START_MS`. */
export function shortenPauses(wav: Uint8Array): Uint8Array {
	const bytes = wav.slice();
	const view = new DataView(bytes.buffer);
	const step = Math.round((view.getUint32(24, true) * STEP_MS) / 1000);
	const samples = new Int16Array(bytes.buffer, HEADER, (bytes.length - HEADER) >> 1);
	let length = 0;
	const keep = (from: number, to: number) => {
		samples.copyWithin(length, from, to);
		length += to - from;
	};
	/** Where the silence began that goes on, in samples. */
	let silence: number | undefined = 0;
	const endSilence = (to: number) => {
		if (silence === undefined) return;
		const longest = ((silence === 0 ? START_MS : LONGEST_MS) / STEP_MS) * step;
		if (to - silence <= longest) keep(silence, to);
		else {
			// Out of its middle: a word's soft end and the next one's soft start stay.
			const before = silence === 0 ? 0 : longest >> 1;
			keep(silence, silence + before);
			keep(to - (longest - before), to);
		}
		silence = undefined;
	};
	for (let at = 0; at < samples.length; at += step) {
		const to = Math.min(at + step, samples.length);
		if (samples.subarray(at, to).every((sample) => Math.abs(sample) < QUIET)) silence ??= at;
		else {
			endSilence(at);
			keep(at, to);
		}
	}
	endSilence(samples.length);
	view.setUint32(4, HEADER - 8 + length * 2, true);
	view.setUint32(40, length * 2, true);
	return bytes.subarray(0, HEADER + length * 2);
}
