// The voices' object on the server, for the Pi's owners (`Voice`), over one `Speech` for as long as the plugin runs: a
// download goes on, and the speech server stays warm, whoever closes their page.

import { join } from "node:path";
import { contribute, defineFacet, invalid, method } from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { ReadingLanguage, ReadingSpeed, ReadingVoice, Voice, VoiceStatus } from "./contract.ts";
import { serverFile, VOICE_FILES } from "./files.ts";
import { readAloudPlugin } from "./plugin.ts";
import { Speech } from "./speech.ts";

/** The voices' status and the start of their download, on the server. */
const Voices = readAloudPlugin.local("voices", {
	version: 1,
	params: {},
	members: { status: VoiceStatus, setUp: method() },
});

/** The one running: a WAV is a call's answer, no state, so `Voice` asks it directly. */
let current: Speech | undefined;

export default defineFacet((host, self) => {
	self.contribute(Preferences, [ReadingLanguage, ReadingVoice, ReadingSpeed]);

	host.serve(Voices, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const status = self.writable<VoiceStatus>({ phase: "missing", percent: 0, problem: null });
		const speech = self.open(
			async () => {
				// The cache: all of it can be downloaded again.
				const folder = join(runtime.value.cacheDir, readAloudPlugin.name);
				const made: Speech = new Speech(folder, serverFile(), VOICE_FILES, (now) => {
					// Closed, it has nobody left to tell.
					if (current === made) status.set(now);
				});
				current = made;
				await made.look();
				return made;
			},
			async (made) => {
				if (current === made) current = undefined;
				await made.close();
			},
		);
		return {
			status: self.derive([status], ([now]) => now),
			setUp: async () => {
				void speech.value.setUp();
				return null;
			},
		};
	});
	// Held from the start, so a download outlives the page that asked for it.
	contribute(host, readAloudPlugin.id("voices-held"), (self) => {
		self.get(Voices, {});
	});

	// The page plays a WAV from its own memory, which Pi's page allows for pictures only.
	contribute(host, readAloudPlugin.id("page-audio"), (self) => {
		self.contribute(Http, { csp: { "media-src": ["blob:"] } });
	});

	host.serve(
		Voice,
		(_params, _principal, _admitted, self) => {
			const voices = self.get(Voices, {});
			return {
				status: self.derive([voices.status], ([now]) => now),
				setUp: (ctx) => voices.setUp(ctx),
				say: async (saying, ctx) => {
					if (current === undefined) throw invalid("args", "read-aloud: turned off");
					try {
						return await current.say(saying, ctx.abortSignal);
					} catch (error) {
						throw invalid("args", `read-aloud: ${error instanceof Error ? error.message : String(error)}`);
					}
				},
			};
		},
		{ admit: admitOwner },
	);
});
