// `Dictation {}` on the server, for the Pi's owners: a recording sent in parts, then transcribed whole on this machine;
// the models to choose from. And the person's three preferences: the language said, the model, and whether a dictation
// is sent by itself. Data only.

import {
	arr,
	bool,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { dictationPlugin } from "./plugin.ts";

/** What the page sends and the model takes: 16 kHz mono 16-bit PCM. */
export const RATE = 16_000;

/** Bytes of PCM in one part: as base64 well under a message's bound. */
export const PART_BYTES = 150_000;

/** The recording id the page makes (`crypto.randomUUID()`). */
const RecordingId = str({ min: 8, max: 64, pattern: "^[A-Za-z0-9-]+$" });

/** The language said: `auto` lets the model tell (parakeet always does). */
export const Language = oneOf("auto", "uk", "en");
export type Language = Static<typeof Language>;

/** A model file to choose: its full path, its file name and size in whole megabytes. */
export const ModelChoice = obj({ path: str(), name: str(), megabytes: num() });
export type ModelChoice = Static<typeof ModelChoice>;

export const Dictation = dictationPlugin.remote("dictation", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	// Owners only (`admitOwner`): the model runs on the server's machine.
	admission: obj({}),
	state: {},
	methods: {
		/** Loads `model` (none: the first found) now, so it is ready when the person stops speaking. */
		warm: method(obj({ model: opt(union([str({ max: 4096 }), nul()])) })),
		/** One part of recording `id`, number `seq`, as base64; answers the recording's size so far in bytes. */
		audio: method(
			obj({ id: RecordingId, seq: int({ min: 0, max: 10_000 }), pcm: str({ min: 1, max: 4 * PART_BYTES }) }),
			obj({ bytes: num() }),
		),
		/** Recording `id` whole, as text said in `language`; the parts are forgotten. */
		transcribe: method(
			obj({ id: RecordingId, language: Language, model: opt(union([str({ max: 4096 }), nul()])) }),
			obj({ text: str() }),
		),
		/** The Handy whisper and parakeet GGUFs under `~/.cache/huggingface/hub`, the preferred first. */
		models: method(obj({}), arr(ModelChoice)),
	},
});

/** The language the person says: Ukrainian until they pick another. */
export const SpokenLanguage = dictationPlugin.preference("language", {
	version: 1,
	schema: Language,
	default: "uk",
});

/** The model the person picked (a full path); `null`: the first one found. */
export const ChosenModel = dictationPlugin.preference("model", {
	version: 1,
	schema: union([str({ min: 1, max: 4096 }), nul()]),
	default: null,
});

/** Whether a dictation in a chat is sent as soon as its words are in; off until the person turns it on. */
export const AutoSend = dictationPlugin.preference("auto-send", { version: 1, schema: bool(), default: false });
