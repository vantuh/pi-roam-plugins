// `Dictation {}` on the server, for the Pi's owners: takes a recording in parts, has it transcribed whole, and shows the
// models. A page whose connection breaks loses its `Dictation`, so the recordings and the transcriber are the plugin's own:
// the page comes back, sends the parts that are missing and takes the words.

import { contribute, defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { AutoSend, ChosenModel, Dictation, RATE, SpokenLanguage } from "./contract.ts";
import { Models, modelPaths, serveModels } from "./models.ts";
import { dictationPlugin } from "./plugin.ts";
import { Recordings } from "./recordings.ts";
import { Transcriber } from "./transcriber.ts";

/** Shorter than half a second is a tap, not a word. */
const MIN_BYTES = RATE;

export default defineFacet((host, self) => {
	self.contribute(Preferences, [SpokenLanguage, ChosenModel, AutoSend]);
	serveModels(host);
	const recordings = new Recordings();
	const transcriber = new Transcriber();
	contribute(host, dictationPlugin.id("recordings-held"), (self) => {
		self.open(
			async () => {},
			() => {
				recordings.close();
				transcriber.dispose();
			},
		);
	});
	host.serve(
		Dictation,
		(_params, _principal, _admitted, self) => {
			const models = self.get(Models, {});
			return {
				warm: async ({ model }) => {
					await transcriber.load(modelPath(model));
					return null;
				},
				missing: async ({ id, parts }) => ({ parts: recordings.missing(id, parts) }),
				audio: async ({ id, seq, pcm }) => {
					const bytes = Buffer.from(pcm, "base64");
					if (bytes.length === 0) throw invalid("args", "an empty part");
					recordings.add(id, seq, bytes);
					return null;
				},
				transcribe: async ({ id, parts, language, model }) => {
					// An Apply in the middle of the sending forgets what came before it.
					if (recordings.missing(id, parts).length > 0) throw invalid("args", "a part of it didn't arrive");
					const text = await recordings.words(id, async (pcm) => {
						if (pcm.length < MIN_BYTES) throw invalid("args", "too short to transcribe");
						const words = await transcriber.transcribe(pcm, modelPath(model), language);
						if (words === "") throw invalid("args", "no words were heard");
						return words;
					});
					return { text };
				},
				forget: async ({ id }) => {
					recordings.forget(id);
					return null;
				},
				models: self.derive([models.models], ([now]) => now),
				offers: self.derive([models.offers], ([now]) => now),
				look: (ctx) => models.look(ctx),
				download: ({ id }, ctx) => models.download({ id }, ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** The model to load: the person's while its file is there, else the first found. */
function modelPath(chosen: string | null | undefined): string {
	const paths = modelPaths();
	const path = paths.find((each) => each === chosen) ?? paths[0];
	if (path === undefined)
		throw invalid(
			"args",
			"no speech model on this machine. Download one in Your settings → Preferences → Dictation.",
		);
	return path;
}
