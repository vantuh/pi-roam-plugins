// The plugin's texts: the speaker's names, the sheet that asks before the download, and the rows in "Your settings".
// The licence's summary is pi-roam-voice's (`messages.ts`).

import { readAloudPlugin } from "./plugin.ts";

export const messages = readAloudPlugin.messages({
	en: {
		read: "Read aloud",
		stop: "Stop reading",
		failed: (why: string) => `Couldn't read it aloud: ${why}`,
		reload: "Reload the page to hear it.",
		empty: "There is nothing to read in it but code.",

		setUpTitle: "Download the voices?",
		setUpWhat:
			"Reading aloud needs its voices: 400 MB, downloaded once and kept on the machine Pi runs on. Answers are turned into speech there, so no text leaves it.",
		setUpLicence:
			"The voices are Supertonic 3 by Supertone, under the OpenRAIL-M licence. In short, nobody may use them to:",
		// One use per line.
		setUpRestrictions: [
			"break the law, or harm, exploit or harass anyone",
			"spread false information, or imitate a person without their consent",
			"publish speech without saying that a machine made it",
			"give medical advice or interpret medical results",
			"discriminate, decide about people's rights automatically, or serve justice, police, immigration or asylum work",
		].join("\n"),
		setUpWhole: "The licence's own words count:",
		setUpRead: "read the licence",
		notNow: "Not now",
		accept: "Accept and download",
		again: "Try again",
		downloadingTitle: "Downloading the voices",
		downloading: (percent: number) => `${percent}% done. You can close this, the download goes on.`,
		readyTitle: "The voices are ready",
		ready: "Press the speaker to listen.",
		failedTitle: "The download failed",
		close: "Close",

		group: "Read aloud",
		language: "Language",
		languageLine:
			"Detect reads each sentence in its own: Ukrainian where it has Cyrillic letters, English elsewhere.",
		auto: "Detect",
		uk: "Ukrainian",
		en: "English",
		speed: "Speed",
		times: (value: number) => `${value.toFixed(2)}×`,
		voice: "Voice",
		female: (number: string) => `Female ${number}`,
		male: (number: string) => `Male ${number}`,
		byDefault: (name: string) => `${name} (default)`,
		sample: "Listen to a sample",
	},
});
