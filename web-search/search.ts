// Web search with no account: DuckDuckGo's plain result pages first, Bing's second, Exa's hosted MCP server third (no
// key needed; `EXA_API_KEY` raises its rate). After Strata's `web-search-ddg.mjs` (MIT, github.com/Niko1221/Strata).
//
// Being polite is the design, because DuckDuckGo refuses a program that asks too fast (Strata saw two searches in 1.2 s
// answered, the third get HTTP 202 "anomaly", and every DuckDuckGo page refused for minutes after):
//   - an ordinary browser User-Agent and the page's own request shape (Referer, Origin, Sec-Fetch-*; nothing hidden);
//   - one request at a time per source, 2.5 to 4 s apart (random, so it does not look like a clock), at most 8 a
//     minute (Exa: 1 to 1.5 s, 20 a minute);
//   - the same question is answered from a cache for 30 minutes, so a model that repeats itself costs nothing;
//   - a source that refuses (a refusal status or a challenge page) is left alone for a cooldown that doubles each time
//     it refuses again (1, 2, 4 … 10 minutes; a `Retry-After` is honoured): asking again only extends a block;
//   - a refused DuckDuckGo HTML page is not followed by its lite page (the same refusal, one more strike);
//   - a timeout, a network error or a server error gets one retry after a short pause, then the next source;
//   - a real search with no results is an answer, not an error: no other source is asked;
//   - when every source refuses, the error tells the model not to retry (`LIMITED_MESSAGE`).
//
// No Pi Roam imports: tested alone with a fake web and a fake clock (`test/search.test.ts`).

import { BING_URL, bingLooksBlocked, parseBing } from "./bing.ts";
import { DDG_HTML_URL, DDG_LITE_URL, ddgLooksBlocked, parseDdgHtml, parseDdgLite } from "./ddg.ts";
import { EXA_MCP_URL, exaRequest, parseExa } from "./exa.ts";
import type { SearchResult, SourceId } from "./results.ts";

/** A browser's User-Agent: the result pages are read the way a browser reads them. */
export const USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const CACHE_MS = 30 * 60_000;
const CACHE_SIZE = 120;
const COOLDOWN_MS = 60_000;
const COOLDOWN_MAX_MS = 10 * 60_000;
const RETRY_PAUSE_MS = 1500;
const TIMEOUT_MS = 15_000;
/** The longest wait for a turn: past it the search is answered "limited" instead of holding the call. */
const WAIT_MAX_MS = 30_000;
/** The longest query sent. */
export const QUERY_MAX = 400;

/** Why a search gave no results: every source refused, none could be reached, the call was cancelled. */
export type SearchFailure = "limited" | "unreachable" | "cancelled";

export class SearchUnavailable extends Error {
	readonly failure: SearchFailure;
	constructor(message: string, failure: SearchFailure, options?: ErrorOptions) {
		super(message, options);
		this.name = "SearchUnavailable";
		this.failure = failure;
	}
}

/** What the tool answers when every source refused: what happened, then what the model should do. */
export const LIMITED_MESSAGE =
	"Web search is limited right now (DuckDuckGo, Bing and Exa refused: too many searches). Do not retry this search: " +
	"go on with what you know, or open a page you already know with web_fetch, and tell the person in one sentence " +
	"that web search was limited. Setting EXA_API_KEY for Pi raises Exa's limit.";
export const UNREACHABLE_MESSAGE =
	"The search could not reach the internet (every source failed or timed out). Do not retry this search now: go on " +
	"with what you know and say that search was unavailable.";
const CANCELLED_MESSAGE = "The search was cancelled.";

export type SearchAnswer = {
	readonly source: SourceId;
	readonly results: readonly SearchResult[];
	readonly cached: boolean;
};

export type SearchDeps = {
	readonly fetch?: typeof globalThis.fetch;
	readonly now?: () => number;
	readonly sleep?: (ms: number) => Promise<void>;
	readonly random?: () => number;
	/** Exa's key, read at each search (`EXA_API_KEY` by default). */
	readonly exaKey?: () => string | undefined;
};

export type WebSearch = {
	search(
		request: { readonly query: string; readonly maxResults?: number },
		signal?: AbortSignal,
	): Promise<SearchAnswer>;
	/** Each source's strikes and cooldown, and the cache's size: for tests and for a status line. */
	status(): Record<SourceId, { strikes: number; refusals: number; blockedForMs: number }> & { cached: number };
};

/** One request at a time, spaced out with a little randomness, and at most `perMinute` a minute. */
class Pacer {
	#starts: number[] = [];
	#last = 0;
	#chain: Promise<void> = Promise.resolve();
	readonly #deps: Required<Pick<SearchDeps, "now" | "sleep" | "random">>;
	readonly #gap: number;
	readonly #jitter: number;
	readonly #perMinute: number;
	constructor(
		deps: Required<Pick<SearchDeps, "now" | "sleep" | "random">>,
		gap: number,
		jitter: number,
		perMinute: number,
	) {
		this.#deps = deps;
		this.#gap = gap;
		this.#jitter = jitter;
		this.#perMinute = perMinute;
	}

	turn(signal: AbortSignal | undefined): Promise<void> {
		const { now, sleep, random } = this.#deps;
		const run = this.#chain.then(async () => {
			const spacing = this.#gap + Math.floor(random() * this.#jitter);
			for (;;) {
				if (signal?.aborted) throw new SearchUnavailable(CANCELLED_MESSAGE, "cancelled");
				const t = now();
				while (this.#starts.length > 0 && t - this.#starts[0]! > 60_000) this.#starts.shift();
				const full = this.#starts.length >= this.#perMinute ? 60_000 - (t - this.#starts[0]!) : 0;
				const wait = this.#last === 0 ? 0 : Math.max(spacing - (t - this.#last), full);
				if (wait <= 0) break;
				if (wait > WAIT_MAX_MS) throw new SearchUnavailable(LIMITED_MESSAGE, "limited");
				await sleep(wait);
			}
			this.#last = now();
			this.#starts.push(this.#last);
		});
		this.#chain = run.catch(() => {});
		return run;
	}
}

/** A source: its pacing and its cooldown after refusals. */
type Source = { readonly id: SourceId; readonly pacer: Pacer; blockedUntil: number; strikes: number; refusals: number };

/** What one source came to: results, a refusal, or a failure to reach it. */
type Outcome = { readonly results: SearchResult[] } | { readonly refused: true } | { readonly failure: unknown };

type Page = { readonly res: Response; readonly status: number; readonly body: string };

const queryKey = (query: string) => query.toLowerCase().replace(/\s+/g, " ").trim();

export function createWebSearch({
	fetch: fetchImpl = globalThis.fetch,
	now = Date.now,
	sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	random = Math.random,
	exaKey = () => process.env.EXA_API_KEY,
}: SearchDeps = {}): WebSearch {
	const cache = new Map<string, { at: number; source: SourceId; results: SearchResult[] }>();
	const clock = { now, sleep, random };
	const source = (id: SourceId, gap: number, jitter: number, perMinute: number): Source => ({
		id,
		pacer: new Pacer(clock, gap, jitter, perMinute),
		blockedUntil: 0,
		strikes: 0,
		refusals: 0,
	});
	const sources = [source("duckduckgo", 2500, 1500, 8), source("bing", 2500, 1500, 8), source("exa", 1000, 500, 20)];

	const refuse = (s: Source, res: Response | undefined) => {
		s.strikes += 1;
		s.refusals += 1;
		const retryAfter = Number(res?.headers.get("retry-after"));
		const asked = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, COOLDOWN_MAX_MS) : 0;
		s.blockedUntil = now() + Math.max(asked, Math.min(COOLDOWN_MS * 2 ** (s.strikes - 1), COOLDOWN_MAX_MS));
	};
	const accepted = (s: Source) => {
		s.strikes = 0;
		s.blockedUntil = 0;
	};

	const headers = (origin: string | undefined, extra: Record<string, string> = {}): Record<string, string> => ({
		"user-agent": USER_AGENT,
		accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
		"accept-language": "en-US,en;q=0.9",
		"upgrade-insecure-requests": "1",
		"sec-fetch-dest": "document",
		"sec-fetch-mode": "navigate",
		"sec-fetch-site": origin === undefined ? "none" : "same-origin",
		"sec-fetch-user": "?1",
		...(origin === undefined ? {} : { referer: `${origin}/`, origin }),
		...extra,
	});

	async function get(url: string, init: RequestInit, signal: AbortSignal | undefined): Promise<Page> {
		const timeout = AbortSignal.timeout(TIMEOUT_MS);
		const res = await fetchImpl(url, {
			redirect: "follow",
			...init,
			signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
		});
		return { res, status: res.status, body: await res.text() };
	}

	/** One request with one retry after a pause for a timeout, a network error or a server error. */
	async function ask(
		s: Source,
		url: string,
		init: RequestInit,
		signal: AbortSignal | undefined,
	): Promise<Page | { failure: unknown }> {
		let failure: unknown;
		for (let attempt = 0; attempt < 2; attempt++) {
			await s.pacer.turn(signal);
			try {
				const page = await get(url, init, signal);
				if (page.status < 500 || page.status > 599) return page;
				failure = new Error(`HTTP ${page.status}`);
			} catch (error) {
				if (signal?.aborted) throw new SearchUnavailable(CANCELLED_MESSAGE, "cancelled", { cause: error });
				failure = error;
			}
			if (attempt === 0) await sleep(RETRY_PAUSE_MS + Math.floor(random() * 1000));
		}
		return { failure };
	}

	async function duckduckgo(s: Source, query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const body = new URLSearchParams({ q: query, b: "", kl: "wt-wt", df: "" }).toString();
		const pages = [
			[DDG_HTML_URL, "https://html.duckduckgo.com", parseDdgHtml],
			[DDG_LITE_URL, "https://lite.duckduckgo.com", parseDdgLite],
		] as const;
		for (const [url, origin, parse] of pages) {
			const page = await ask(
				s,
				url,
				{ method: "POST", headers: headers(origin, { "content-type": "application/x-www-form-urlencoded" }), body },
				signal,
			);
			if ("failure" in page) return page;
			// A refusal of the first page is one for the whole address: the lite page would only add a strike.
			if (ddgLooksBlocked(page.status, page.body)) {
				refuse(s, page.res);
				return { refused: true };
			}
			const results = parse(page.body);
			if (results.length > 0) {
				accepted(s);
				return { results };
			}
		}
		accepted(s);
		return { results: [] };
	}

	async function bing(s: Source, query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const url = `${BING_URL}?${new URLSearchParams({ q: query, setlang: "en" })}`;
		const page = await ask(s, url, { method: "GET", headers: headers(undefined) }, signal);
		if ("failure" in page) return page;
		if (bingLooksBlocked(page.status, page.body)) {
			refuse(s, page.res);
			return { refused: true };
		}
		accepted(s);
		return { results: parseBing(page.body) };
	}

	async function exa(s: Source, query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const key = exaKey()?.trim();
		const page = await ask(
			s,
			EXA_MCP_URL,
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					accept: "application/json, text/event-stream",
					...(key ? { "x-api-key": key } : {}),
				},
				body: exaRequest(query, 10),
			},
			signal,
		);
		if ("failure" in page) return page;
		if (page.status === 429) {
			refuse(s, page.res);
			return { refused: true };
		}
		if (page.status >= 400) return { failure: new Error(`Exa: HTTP ${page.status}`) };
		const answer = parseExa(page.body);
		if (answer.kind === "limited") {
			refuse(s, page.res);
			return { refused: true };
		}
		if (answer.kind === "error") return { failure: new Error(`Exa: ${answer.text}`) };
		accepted(s);
		return { results: answer.results };
	}

	const run: Record<SourceId, (s: Source, query: string, signal: AbortSignal | undefined) => Promise<Outcome>> = {
		duckduckgo,
		bing,
		exa,
	};

	return {
		async search({ query: asked, maxResults = 8 }, signal) {
			const query = asked.trim().slice(0, QUERY_MAX);
			const key = queryKey(query);
			const hit = cache.get(key);
			if (hit !== undefined && now() - hit.at < CACHE_MS)
				return { source: hit.source, results: hit.results.slice(0, maxResults), cached: true };
			let limited = false;
			for (const s of sources) {
				// Asked again too soon: that only extends a block.
				if (s.blockedUntil > now()) {
					limited = true;
					continue;
				}
				const outcome = await run[s.id](s, query, signal);
				if ("refused" in outcome) {
					limited = true;
					continue;
				}
				if ("failure" in outcome) continue;
				cache.set(key, { at: now(), source: s.id, results: outcome.results });
				if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
				return { source: s.id, results: outcome.results.slice(0, maxResults), cached: false };
			}
			throw limited
				? new SearchUnavailable(LIMITED_MESSAGE, "limited")
				: new SearchUnavailable(UNREACHABLE_MESSAGE, "unreachable");
		},
		status() {
			const of = (s: Source) => ({
				strikes: s.strikes,
				refusals: s.refusals,
				blockedForMs: Math.max(0, s.blockedUntil - now()),
			});
			const [d, b, e] = sources as [Source, Source, Source];
			return { duckduckgo: of(d), bing: of(b), exa: of(e), cached: cache.size };
		},
	};
}
