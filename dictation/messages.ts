// The plugin's texts: the mic's names and refusals, and the rows in "Your settings".

import { dictationPlugin } from "./plugin.ts";

export const messages = dictationPlugin.messages({
	en: {
		start: "Dictate",
		stop: "Stop and transcribe",
		transcribing: "Transcribing…",
		loading: "Loading the dictation model…",
		unsupported: "Recording needs a secure page (HTTPS or localhost) and a browser with a microphone.",
		nothing: "Nothing was recorded.",
		tooShort: "Too short to transcribe.",
		noMic: (why: string) => `No microphone: ${why}`,
		group: "Dictation",
		language: "Language you speak",
		languageLine: "Whisper takes it as a hint; parakeet tells by itself.",
		auto: "Detect",
		uk: "Ukrainian",
		en: "English",
		model: "Model",
		modelLine: "A Handy whisper or parakeet GGUF on this machine.",
		autoSend: "Send by itself",
		autoSendLine: "In a chat, stopping the mic also sends the message.",
		firstFound: "The first one found",
		noModels: "None found",
		size: (name: string, megabytes: number) => `${name} · ${megabytes} MB`,
	},
});
