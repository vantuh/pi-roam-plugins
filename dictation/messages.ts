// The plugin's texts: the mic's names and refusals, what a recording waits for, and the rows in "Your settings".

import { dictationPlugin } from "./plugin.ts";

export const messages = dictationPlugin.messages({
	en: {
		start: "Dictate",
		waiting: "Waiting for the microphone…",
		stop: "Stop and transcribe",
		transcribing: "Transcribing…",
		loading: "Loading the dictation model…",
		unsupported: "Recording needs a secure page (HTTPS or localhost) and a browser with a microphone.",
		nothing: "Nothing was recorded.",
		tooShort: "Too short to transcribe.",
		tooLong: (minutes: number) => `${minutes} minutes is the most at once. What you said goes on to its words.`,
		offline: "Saved. Goes out when you are online.",
		offlineUnsaved: "Not sent yet. Keep this page open until you are online.",
		offlineName: "A recording waits until you are online",
		failed: (why: string) => `Not transcribed: ${why}`,
		failedName: "A recording wasn't transcribed",
		throwAway: "Throw the recording away",
		noMic: (why: string) => `No microphone: ${why}`,
		group: "Dictation",
		language: "Language you speak",
		languageLine: "Whisper takes it as a hint; parakeet tells by itself.",
		auto: "Detect",
		uk: "Ukrainian",
		en: "English",
		model: "Model",
		modelLine: "A Handy whisper or parakeet GGUF on this machine.",
		getModel: "Get a speech model",
		getModelNote: "It is downloaded once, to the machine Pi runs on, and hears you there. One is enough.",
		parakeet: "Parakeet Ultra",
		parakeetLine:
			"Faster, and more accurate for plain Ukrainian or English. Writes English terms inside Ukrainian as they sound. By Moondream, made from NVIDIA's Parakeet. CC BY 4.0.",
		whisper: "Whisper large-v3-turbo",
		whisperLine:
			"Slower, about half a second a phrase. Better at English terms inside Ukrainian, such as React or pull request. By OpenAI. MIT.",
		download: (megabytes: number) => `Download ${megabytes} MB`,
		downloading: (name: string) => `Downloading ${name}`,
		again: "Try again",
		here: "Here",
		autoSend: "Send by itself",
		autoSendLine: "In a chat, stopping the mic also sends the message.",
		firstFound: "The first one found",
		noModels: "None found",
		size: (name: string, megabytes: number) => `${name} · ${megabytes} MB`,
	},
});
