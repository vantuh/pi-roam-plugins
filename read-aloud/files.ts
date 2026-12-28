// Written from pi-roam-voice v0.2.0 (https://github.com/badlogic/pi-roam-voice, MIT, Copyright (c) 2026 Mario Zechner):
// its speech server `pi-speech` as its CI built it (`executables.ts`) and the voices it reads
// (`speech/crates/engine/src/models.rs`). Each file is used only with the length and the sha256 written here.

/** A file to download: its place in the plugin's folder, where from, its length and its content's sha256 in hex. */
export type Download = {
	readonly path: string;
	readonly url: string;
	readonly size: number;
	readonly sha256: string;
};

/** Supertonic 3's commit on Hugging Face. */
const VOICES = "https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323";

/** pi-roam-voice's `release` branch at v0.2.0. */
const SERVERS = "https://raw.githubusercontent.com/badlogic/pi-roam-voice/528bc0edfc2f59181224c3976e2149689a624104/bin";

const voice = (name: string, size: number, sha256: string): Download => ({
	path: `models/supertonic3/${name}`,
	url: `${VOICES}/${name}`,
	size,
	sha256,
});

/** The voices: Supertonic 3 by Supertone, OpenRAIL-M (`LICENCE_URL`). */
export const VOICE_FILES: readonly Download[] = [
	voice("onnx/duration_predictor.onnx", 3_700_147, "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db"),
	voice("onnx/text_encoder.onnx", 36_416_150, "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff"),
	voice("onnx/tts.json", 8_253, "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09"),
	voice("onnx/unicode_indexer.json", 277_676, "9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f"),
	voice("onnx/vector_estimator.onnx", 256_534_781, "883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c"),
	voice("onnx/vocoder.onnx", 101_424_195, "085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba"),
	voice("voice_styles/F1.json", 292_046, "bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2"),
	voice("voice_styles/F2.json", 292_423, "7c722c6a72707b1a77f035d67f0d1351ba187738e06f7683e8c72b1df3477fc6"),
	voice("voice_styles/F3.json", 290_794, "12f6ef2573baa2defa1128069cb59f203e3ab67c92af77b42df8a0e3a2f7c6ab"),
	voice("voice_styles/F4.json", 291_808, "c2fa764c1225a76dfc3e2c73e8aa4f70d9ee48793860eb34c295fff01c2e032b"),
	voice("voice_styles/F5.json", 291_479, "45966e73316415626cf41a7d1c6f3b4c70dbc1ba2bee5c1978ef0ce33244fc8d"),
	voice("voice_styles/M1.json", 291_748, "e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b"),
	voice("voice_styles/M2.json", 292_055, "b76cbf62bac707c710cf0ae5aba5e31eea1a6339a9734bfae33ab98499534a50"),
	voice("voice_styles/M3.json", 290_198, "ea1ac35ccb91b0d7ecad533a2fbd0eec10c91513d8951e3b25fbba99954e159b"),
	voice("voice_styles/M4.json", 291_522, "ca8eefad4fcd989c9379032ff3e50738adc547eeb5e221b82593a6d7b3bac303"),
	voice("voice_styles/M5.json", 291_469, "dd22b92740314321f8ae11c5e87f8dd60d060f15dd3a632b5adf77f471f77af2"),
];

/** The voices' licence, whole. */
export const LICENCE_URL =
	"https://huggingface.co/Supertone/supertonic-3/blob/3cadd1ee6394adea1bd021217a0e650ede09a323/LICENSE";

/**
 * The recognizer `pi-speech` also asks for before it says anything, though it reads it only to listen, which nothing
 * here does. It checks the file's length alone, so an empty (sparse) file of that length stands in for 740 MB.
 */
export const UNUSED_RECOGNIZER = { path: "models/parakeet/parakeet-tdt-0.6b-v3-Q8_0.gguf", size: 739_508_576 } as const;

const server = (system: string, size: number, sha256: string): Download => ({
	path: `bin/pi-speech-${sha256.slice(0, 16)}`,
	url: `${SERVERS}/pi-speech-${system}`,
	size,
	sha256,
});

const SERVER_FILES: Readonly<Record<string, Download>> = {
	"darwin-arm64": server(
		"darwin-arm64",
		5_247_520,
		"74b76deab37b8144e058fdeac2f3c0d4088d5a81a1b843e7ee05f8658fcbeaf3",
	),
	"darwin-x64": server("darwin-x64", 5_649_344, "42b932b269301e540fd4b324c54265a5ee6c5a632e4d939b41e26fc0f0647480"),
	"linux-arm64": server("linux-arm64", 5_379_536, "6c3f47b2f9faaf23b97d2e3728584dd264298d4d5747456c1c23720108fc9f30"),
	"linux-x64": server("linux-x64", 6_113_256, "8f564fcf2f401bce6719d6d41fbcc6d463c518d79bfba6803264ad5d2e57cbfd"),
};

/** The speech server for a system; none where there is none for it (Windows has one, but nobody tried it here). */
export const serverFile = (platform: string = process.platform, arch: string = process.arch): Download | undefined =>
	SERVER_FILES[`${platform}-${arch}`];
