// `Voice {}` on the server, for the Pi's owners: whether the voices are on this machine, their download, and a piece of
// text said as a WAV. And the person's three preferences: the language, the voice and the speed. Data only.

import { bytes, method, nul, num, obj, oneOf, Server, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { readAloudPlugin } from "./plugin.ts";

/** What a piece is said in. */
export const SpokenLanguage = oneOf("uk", "en");
export type SpokenLanguage = Static<typeof SpokenLanguage>;

/** Supertonic 3's voices, the default first. */
export const VoiceName = oneOf("F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5");
export type VoiceName = Static<typeof VoiceName>;

/** The most characters of one piece: what the speech server takes is 2000, and a WAV has to stay small. */
export const PIECE_MAX = 400;

/**
 * How far the voices are: `missing` (nobody accepted their licence here yet), `downloading`, `failed` (`problem` says
 * why), `ready`; `unsupported`: there is no speech server for this machine's system.
 */
export const VoiceStatus = obj({
	phase: oneOf("missing", "downloading", "failed", "ready", "unsupported"),
	/** Of the download, 0 to 100. */
	percent: num(),
	problem: union([str(), nul()]),
});
export type VoiceStatus = Static<typeof VoiceStatus>;

export const Voice = readAloudPlugin.remote("voice", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	// Owners only (`admitOwner`): the voices are downloaded to and run on the server's machine.
	admission: obj({}),
	state: { status: VoiceStatus },
	methods: {
		/** The person accepted the voices' licence: downloads them. Answers at once; `status` tells how far it is. */
		setUp: method(),
		/** `text` said, as a WAV. */
		say: method(obj({ text: str({ min: 1, max: PIECE_MAX }), language: SpokenLanguage, voice: VoiceName }), bytes()),
	},
});

/** The language answers are read in; `auto`: each sentence by its letters. */
export const ReadingLanguage = readAloudPlugin.preference("language", {
	version: 1,
	schema: oneOf("auto", "uk", "en"),
	default: "auto",
});

export const ReadingVoice = readAloudPlugin.preference("voice", { version: 1, schema: VoiceName, default: "F1" });

/** The slowest and the fastest speed offered. */
export const SPEED_MIN = 0.8;
export const SPEED_MAX = 2;

/** How fast it is played: the voices always speak at their own pace (`player.ts` says why). */
export const ReadingSpeed = readAloudPlugin.preference("speed", {
	version: 1,
	schema: num({ min: 0.5, max: SPEED_MAX }),
	default: 1.05,
});
