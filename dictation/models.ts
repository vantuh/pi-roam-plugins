// The speech models on the server's machine: the Handy GGUFs in Hugging Face's cache, whoever put them there, and the
// two this plugin downloads into it itself. Held from the plugin's start, so a download outlives the page that asked.

import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { arr, contribute, type FacetHost, method, obj, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { type Download, fetchFile, reasonOf } from "../read-aloud/download.ts";
import { ModelChoice, Offer, OfferId } from "./contract.ts";
import { dictationPlugin } from "./plugin.ts";

/** Where Handy keeps the GGUFs it downloaded, as `hf download` does. */
const HUB = join(homedir(), ".cache", "huggingface", "hub");
/** The Handy families offered, by the prefix Handy's cache gives their repositories. */
const REPOS = ["whisper-", "parakeet-"].map((family) => `models--handy-computer--${family}`);

/** `file` of Handy's repository `repo` at `commit`, at its place in Hugging Face's cache. */
const handy = (repo: string, commit: string, file: string, size: number, sha256: string): Download => ({
	path: `models--handy-computer--${repo}/snapshots/${commit}/${file}`,
	url: `https://huggingface.co/handy-computer/${repo}/resolve/${commit}/${file}`,
	size,
	sha256,
});

/** What is offered for download. */
export const DOWNLOADS: Readonly<Record<OfferId, Download>> = {
	"parakeet-ultra": handy(
		"parakeet-ultra-gguf",
		"a1539be1b849ea7463b88343e5277b373d0c4ea9",
		"parakeet-ultra-Q8_0.gguf",
		740_363_168,
		"007a59761e9258779f189df396b50d12b83bb5b79e66df4b955c230d2f2a0a59",
	),
	"whisper-turbo": handy(
		"whisper-large-v3-turbo-gguf",
		"18ada752005f5fddef499256f9a458d0b37a203a",
		"whisper-large-v3-turbo-Q8_0.gguf",
		886_381_728,
		"257aa7ec9121c22c167d5e2c49e3e76b4ba0e6e27ebc13074eba0a80f8190220",
	),
};

const OFFERED = Object.keys(DOWNLOADS) as OfferId[];

/** The names in a folder; none where it isn't there. */
function names(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

/** Every whisper or parakeet GGUF of Handy's: the Q8_0 large-v3-turbo first, the rest of the turbos, then others. */
export function modelPaths(hub = HUB): string[] {
	const found: string[] = [];
	for (const repo of names(hub).filter((name) => REPOS.some((prefix) => name.startsWith(prefix)))) {
		const snapshots = join(hub, repo, "snapshots");
		for (const revision of names(snapshots)) {
			const dir = join(snapshots, revision);
			for (const file of names(dir)) if (file.endsWith(".gguf")) found.push(join(dir, file));
		}
	}
	const turbo = found.filter((path) => path.includes("large-v3-turbo"));
	const best = turbo.find((path) => path.includes("Q8_0"));
	return [
		...(best === undefined ? [] : [best]),
		...turbo.filter((path) => path !== best),
		...found.filter((path) => !path.includes("large-v3-turbo")),
	];
}

function choices(hub: string): ModelChoice[] {
	return modelPaths(hub).flatMap((path) => {
		try {
			return [{ path, name: basename(path), megabytes: Math.round(statSync(path).size / (1024 * 1024)) }];
		} catch {
			return [];
		}
	});
}

export type ModelsNow = { readonly models: ModelChoice[]; readonly offers: Offer[] };

/** What is there and what is on its way, told at each change. */
export class ModelStore {
	readonly #hub: string;
	readonly #downloads: Readonly<Record<OfferId, Download>>;
	readonly #tell: (now: ModelsNow) => void;
	/** The downloads that run or failed; one that is done has its file to show for it. */
	readonly #under = new Map<OfferId, Pick<Offer, "phase" | "percent" | "problem">>();
	readonly #closing = new AbortController();

	constructor(tell: (now: ModelsNow) => void, hub = HUB, downloads = DOWNLOADS) {
		this.#tell = tell;
		this.#hub = hub;
		this.#downloads = downloads;
	}

	/** Reads the folders again. */
	look(): void {
		if (this.#closing.signal.aborted) return;
		const models = choices(this.#hub);
		const offers = OFFERED.map((id): Offer => {
			const { path, size } = this.#downloads[id];
			// Under any revision: Handy or `hf` may have brought another one of the same file.
			const here = models.some((model) => model.name === basename(path));
			const state = here ? undefined : this.#under.get(id);
			const phase = here ? "here" : (state?.phase ?? "missing");
			const megabytes = Math.round(size / (1000 * 1000));
			return { id, megabytes, phase, percent: state?.percent ?? 0, problem: state?.problem ?? null };
		});
		this.#tell({ models, offers });
	}

	/** Downloads `id`; one that already runs goes on. */
	async download(id: OfferId): Promise<void> {
		if (this.#under.get(id)?.phase === "downloading") return;
		const file = this.#downloads[id];
		let done = 0;
		let percent = 0;
		const say = (phase: "downloading" | "failed", problem: string | null = null) => {
			this.#under.set(id, { phase, percent, problem });
			this.look();
		};
		say("downloading");
		try {
			await fetchFile(
				file,
				this.#hub,
				(bytes) => {
					done += bytes;
					const now = Math.floor((100 * done) / file.size);
					if (now === percent) return;
					percent = now;
					say("downloading");
				},
				this.#closing.signal,
			);
			this.#under.delete(id);
			this.look();
		} catch (error) {
			say("failed", reasonOf(error));
		}
	}

	/** Ends the downloads that run. */
	close(): void {
		this.#closing.abort();
	}
}

/** The store on the server, for `Dictation` to show. */
export const Models = dictationPlugin.local("models", {
	version: 1,
	params: {},
	members: {
		models: arr(ModelChoice),
		offers: arr(Offer),
		look: method(),
		download: method(obj({ id: OfferId })),
	},
});

/** Serves `Models` on `host` and holds it from the start. */
export function serveModels(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Models, (_params, self) => {
		const now = self.writable<ModelsNow>({ models: [], offers: [] });
		const store = self.open(
			async () => {
				const made = new ModelStore((next) => now.set(next));
				made.look();
				return made;
			},
			(made) => made.close(),
		);
		return {
			models: self.derive([now], ([{ models }]) => models),
			offers: self.derive([now], ([{ offers }]) => offers),
			look: async () => {
				store.value.look();
				return null;
			},
			download: async ({ id }) => {
				void store.value.download(id);
				return null;
			},
		};
	});
	contribute(host, dictationPlugin.id("models-held"), (self) => {
		self.get(Models, {});
	});
}
