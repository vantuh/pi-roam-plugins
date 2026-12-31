// The page's half of dictation: record the microphone, resample to what the model takes (16 kHz mono 16-bit PCM), and
// send it in parts; and the two tones. Ported from pi-durable-agent's `dictation` (itself from Pi Pocket's).

import { PART_BYTES, RATE } from "./contract.ts";

/** Shorter than this is a tap, not a word; the server refuses it too. */
export const MIN_SECONDS = 0.5;

/** A recorder's type, in the order the browsers name them: Chrome and Safari differ. */
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

/** Whether the mic can work here: a recorder, the microphone API, and a page browsers give it to. */
export function supportsRecording(): boolean {
	return globalThis.isSecureContext && typeof MediaRecorder !== "undefined" && navigator.mediaDevices !== undefined;
}

export function recorderType(): string | undefined {
	return TYPES.find((each) => MediaRecorder.isTypeSupported(each));
}

/** The microphone, mono, with the room's echo and hum filtered: both reach the model as words otherwise. */
export function microphone(): Promise<MediaStream> {
	return navigator.mediaDevices.getUserMedia({
		audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
	});
}

/**
 * Keeps the screen on until the answer is called: a phone that locks ends the recording. The browser lets go whenever the
 * page is hidden, so it is asked again when the page is back; one that refuses (a low battery) locks as ever.
 */
export function keepScreenOn(): () => void {
	const over = new AbortController();
	let lock: WakeLockSentinel | undefined;
	const ask = async () => {
		if (document.visibilityState !== "visible") return;
		const got = await navigator.wakeLock?.request("screen").catch(() => undefined);
		if (over.signal.aborted) void got?.release();
		else lock = got;
	};
	document.addEventListener("visibilitychange", () => void ask(), { signal: over.signal });
	void ask();
	return () => {
		over.abort();
		void lock?.release();
	};
}

/** What the recorder heard, as 16 kHz mono 16-bit samples; `undefined` when shorter than a word. */
export async function toPcm(blob: Blob): Promise<Int16Array | undefined> {
	const context = new AudioContext();
	let decoded: AudioBuffer;
	try {
		decoded = await context.decodeAudioData(await blob.arrayBuffer());
	} finally {
		await context.close();
	}
	if (decoded.duration < MIN_SECONDS) return undefined;
	const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE);
	const source = offline.createBufferSource();
	source.buffer = decoded;
	source.connect(offline.destination);
	source.start();
	const channel = (await offline.startRendering()).getChannelData(0);
	const pcm = new Int16Array(channel.length);
	for (let at = 0; at < channel.length; at++) pcm[at] = Math.max(-1, Math.min(1, channel[at] ?? 0)) * 0x7fff;
	return pcm;
}

/** The PCM in parts of `PART_BYTES`, each as base64. */
export function partsOf(pcm: Int16Array): string[] {
	const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
	const parts: string[] = [];
	for (let at = 0; at < bytes.length; at += PART_BYTES) parts.push(toBase64(bytes.subarray(at, at + PART_BYTES)));
	return parts;
}

/** Bytes as base64, in pieces: one call with a whole part would exceed the stack. */
function toBase64(bytes: Uint8Array): string {
	let text = "";
	for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
	return btoa(text);
}

let tones: AudioContext | undefined;

/** A short tone: rising when dictation starts, falling when it ends. */
export function beep(rising: boolean): void {
	try {
		tones ??= new AudioContext();
		const now = tones.currentTime;
		const [from, to] = rising ? [660, 880] : [880, 660];
		const tone = tones.createOscillator();
		const volume = tones.createGain();
		void tones.resume();
		tone.frequency.setValueAtTime(from, now);
		tone.frequency.setValueAtTime(to, now + 0.08);
		volume.gain.setValueAtTime(0.0001, now);
		volume.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
		volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
		tone.connect(volume).connect(tones.destination);
		tone.start(now);
		tone.stop(now + 0.17);
	} catch {
		// No sound where the browser refuses it.
	}
}
