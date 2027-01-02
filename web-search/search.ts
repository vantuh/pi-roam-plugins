// Web search with no account: DuckDuckGo's plain result page first, then Exa's hosted MCP server (no key needed;
// `EXA_API_KEY` raises its rate). After Strata's `web-search-ddg.mjs` (MIT, github.com/Niko1221/Strata),
// with DuckDuckGo's budget from pi-web-access (MIT, Nico Bailon, `duckduckgo-rate-limit.ts`, measured in its #661).
//
// Being polite is the design. DuckDuckGo shows its bot check to the whole IP, browsers included, for 7 to 30 minutes
// once too many searches come from it; only the number of requests matters (not the User-Agent, POST or the lite page).
// pi-web-access's tests from one home IP: 2 s apart was blocked after 3 to 34 searches, 5 s apart after 22 in 10
// minutes; 10 s apart with at most 10 in 10 minutes ran 60 searches in 54 minutes from three processes with no check,
// and a retry soon after a block brought it back. So:
//   - an ordinary browser User-Agent and the page's own request shape (Referer, Origin, Sec-Fetch-*; nothing hidden);
//   - per source a spacing and a budget (`POLICIES`): DuckDuckGo 10 s apart and 10 in 10 minutes; Exa less strictly (no
//     measurements: a guess);
//   - a source whose next free slot, behind the searches already waiting, is more than 20 s away is passed over for this
//     search, not waited for;
//   - a source that refuses (a refusal status, a challenge page, Exa's rate limit) gets no request for a cooldown that
//     doubles each time it refuses again (DuckDuckGo 30 minutes up to 2 hours); a `Retry-After` is honoured;
//   - the sources count by address, so the starts and the cooldowns are kept in a file (`statePath`) that every worker
//     process on this machine shares;
//   - Exa's per-second limit (a 429 asking to wait 5 s or less) is waited out, twice at most;
//   - the same question is answered from a cache for 30 minutes, so a model that repeats itself costs nothing;
//   - a timeout, a network error or a server error gets one retry after a short pause, then the next source;
//   - a page that says it found nothing is an answer; one with no results it can be read from is the next source's turn;
//   - when every source refuses, the error tells the model not to retry (`LIMITED_MESSAGE`).
//
// No Pi Roam imports: tested alone with a fake web and a fake clock (`test/search.test.ts`).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DDG_HTML_URL, ddgLooksBlocked, ddgSaysNoResults, parseDdgHtml } from "./ddg.ts";
import { EXA_MCP_URL, exaRequest, parseExa } from "./exa.ts";
import type { SearchResult, SourceId } from "./results.ts";

/** A browser's User-Agent: the result pages are read the way a browser reads them. */
export const USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Where the starts and the cooldowns are kept, shared by every worker process of this user. */
export const STATE_PATH = join(homedir(), ".cache", "vantuh-web-search", "cooldowns.json");

const MINUTE = 60_000;

/** How one source is asked: the spacing, the budget and the cooldown after a refusal. */
type Policy = {
	readonly gapMs: number;
	readonly jitterMs: number;
	readonly maxStarts: number;
	readonly windowMs: number;
	readonly cooldownMs: number;
	readonly cooldownMaxMs: number;
};

export const POLICIES: Readonly<Record<SourceId, Policy>> = {
	duckduckgo: {
		gapMs: 10_000,
		jitterMs: 1500,
		maxStarts: 10,
		windowMs: 10 * MINUTE,
		cooldownMs: 30 * MINUTE,
		cooldownMaxMs: 120 * MINUTE,
	},
	exa: { gapMs: 1000, jitterMs: 500, maxStarts: 20, windowMs: MINUTE, cooldownMs: MINUTE, cooldownMaxMs: 60 * MINUTE },
};

const CACHE_MS = 30 * MINUTE;
const CACHE_SIZE = 120;
const RETRY_PAUSE_MS = 1500;
const TIMEOUT_MS = 15_000;
/** The longest wait for a source's turn, a retry's too: past it the source is passed over for this search. */
const WAIT_MAX_MS = 20_000;
/** Exa's per-second limit: a 429 asking to wait this long or less is waited out, `EXA_RETRIES` times at most. */
const EXA_WAIT_MAX_MS = 5000;
const EXA_RETRIES = 2;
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
	"Web search is limited right now (DuckDuckGo, Exa or both refuse, or were asked too much). Do not retry this " +
	"search: go on with what you know, or open a page you already know with web_fetch, and tell the person in one " +
	"sentence that web search was limited. Setting EXA_API_KEY for Pi raises Exa's limit.";
export const UNREACHABLE_MESSAGE =
	"The search got no answer it could use (every source failed or timed out). Do not retry this search now: go on " +
	"with what you know and say that search was unavailable.";
const CANCELLED_MESSAGE = "The search was cancelled.";

export type SearchAnswer = {
	readonly source: SourceId;
	readonly results: readonly SearchResult[];
	/** What the source says it changed about the query. */
	readonly note?: string;
	readonly cached: boolean;
};

export type SearchDeps = {
	readonly fetch?: typeof globalThis.fetch;
	readonly now?: () => number;
	readonly sleep?: (ms: number) => Promise<void>;
	readonly random?: () => number;
	/** Exa's key, read at each search (`EXA_API_KEY` by default). */
	readonly exaKey?: () => string | undefined;
	/** The file the starts and the cooldowns are shared through (`STATE_PATH` by default); `null`: this process only. */
	readonly statePath?: string | null;
};

/** One source's state: its refusals, and its cooldown. */
export type SourceStatus = { refusals: number; blockedForMs: number; nextCooldownMs: number };

export type WebSearch = {
	search(
		request: { readonly query: string; readonly maxResults?: number },
		signal?: AbortSignal,
	): Promise<SearchAnswer>;
	/** Each source's refusals and cooldown, and the cache's size: for tests and for a status line. */
	status(): Record<SourceId, SourceStatus> & { cached: number };
};

type Clock = Required<Pick<SearchDeps, "now" | "sleep" | "random">>;

/** A source's starts in the file every process shares; empty where it can't be read. */
type SharedStarts = { read(): number[]; write(starts: readonly number[]): void };

/** Starts `gapMs` (and a little randomness) apart, at most `maxStarts` in any `windowMs`. */
class Pacer {
	/**
	 * When this process's requests started, and when those that wait will: a slot is taken at once, so the next search
	 * sees it.
	 */
	#own: number[] = [];
	readonly #clock: Clock;
	readonly #policy: Policy;
	readonly #shared: SharedStarts;
	constructor(clock: Clock, policy: Policy, shared: SharedStarts) {
		this.#clock = clock;
		this.#policy = policy;
		this.#shared = shared;
	}

	/** The starts of every process that count at `t`, in order. */
	#starts(t: number): number[] {
		const counts = (start: number) => start > t - this.#policy.windowMs && start <= t + WAIT_MAX_MS;
		this.#own = this.#own.filter(counts);
		return [...new Set([...this.#own, ...this.#shared.read().filter(counts)])].sort((a, b) => a - b);
	}

	/** Waits for the next free slot; `false` at once (and no slot taken) when it comes after `latest`. */
	async turn(latest: number, signal: AbortSignal | undefined): Promise<boolean> {
		const { sleep, random, now } = this.#clock;
		const { gapMs, jitterMs, maxStarts, windowMs } = this.#policy;
		if (signal?.aborted) throw new SearchUnavailable(CANCELLED_MESSAGE, "cancelled");
		const t = now();
		const starts = this.#starts(t);
		const last = starts.at(-1);
		const spaced = last === undefined ? t : last + gapMs + Math.floor(random() * jitterMs);
		const full = starts.length < maxStarts ? t : starts[starts.length - maxStarts]! + windowMs;
		const slot = Math.max(t, spaced, full);
		if (slot > latest) return false;
		this.#own.push(slot);
		this.#shared.write([...starts, slot]);
		if (slot > t) await sleep(slot - t);
		if (signal?.aborted) {
			this.#own = this.#own.filter((start) => start !== slot);
			this.#shared.write(this.#starts(now()).filter((start) => start !== slot));
			throw new SearchUnavailable(CANCELLED_MESSAGE, "cancelled");
		}
		return true;
	}
}

/** A source's cooldown: until when it gets no request, and the pause its next refusal starts. */
type Cooldown = { blockedUntil: number; nextMs: number };

/** What the shared file holds of each source. */
type Shared = { readonly [id in SourceId]?: Partial<Cooldown> & { readonly starts?: readonly number[] } };

/** A source: its pacing, its cooldown and how often it refused. */
type Source = {
	readonly id: SourceId;
	readonly policy: Policy;
	readonly pacer: Pacer;
	cooldown: Cooldown;
	refusals: number;
};

/** What one source came to: results, a refusal, its budget spent for now, or a failure to reach or read it. */
type Outcome =
	| { readonly results: SearchResult[]; readonly note?: string }
	| { readonly refused: true }
	| { readonly busy: true }
	| { readonly failure: unknown };

type Page = { readonly res: Response; readonly status: number; readonly body: string };

const queryKey = (query: string) => query.toLowerCase().replace(/\s+/g, " ").trim();

/** A `Retry-After` in milliseconds: seconds or an HTTP date; `undefined` when absent or unreadable. */
export function retryAfterMs(res: Response | undefined, now: number): number | undefined {
	const value = res?.headers.get("retry-after")?.trim();
	if (value === undefined || value === "") return undefined;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return seconds >= 0 ? seconds * 1000 : undefined;
	const at = Date.parse(value);
	return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
}

export function createWebSearch({
	fetch: fetchImpl = globalThis.fetch,
	now = Date.now,
	sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	random = Math.random,
	exaKey = () => process.env.EXA_API_KEY,
	statePath = STATE_PATH,
}: SearchDeps = {}): WebSearch {
	const cache = new Map<string, { at: number; answer: Omit<SearchAnswer, "cached"> }>();
	const clock = { now, sleep, random };

	// The shared file is best effort: unreadable or unwritable, each process keeps its own starts and cooldowns, and a
	// search never fails for it. Two processes that write in the same moment can lose one's entry.
	const shared = (): Shared => {
		if (statePath === null) return {};
		try {
			const saved: unknown = JSON.parse(readFileSync(statePath, "utf8"));
			return typeof saved === "object" && saved !== null ? saved : {};
		} catch {
			return {};
		}
	};
	const share = (id: SourceId, change: Shared[SourceId]) => {
		if (statePath === null) return;
		try {
			const saved = shared();
			mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
			const tmp = `${statePath}.${process.pid}.tmp`;
			writeFileSync(tmp, JSON.stringify({ ...saved, [id]: { ...saved[id], ...change } }), { mode: 0o600 });
			renameSync(tmp, statePath);
		} catch {
			// Best effort, as above.
		}
	};

	const sources: Source[] = (["duckduckgo", "exa"] as const).map((id) => ({
		id,
		policy: POLICIES[id],
		pacer: new Pacer(clock, POLICIES[id], {
			read: () => {
				const starts: unknown = shared()[id]?.starts;
				return Array.isArray(starts) ? starts.filter((start) => typeof start === "number") : [];
			},
			write: (starts) => share(id, { starts }),
		}),
		cooldown: { blockedUntil: 0, nextMs: POLICIES[id].cooldownMs },
		refusals: 0,
	}));

	const load = () => {
		const saved = shared();
		for (const s of sources) {
			const { blockedUntil, nextMs } = saved[s.id] ?? {};
			if (typeof blockedUntil !== "number" || typeof nextMs !== "number" || !(nextMs > 0)) continue;
			// A cooldown past the cap comes from a clock that moved back, or a damaged file.
			if (!(blockedUntil <= now() + s.policy.cooldownMaxMs)) continue;
			if (blockedUntil >= s.cooldown.blockedUntil)
				s.cooldown = { blockedUntil, nextMs: Math.min(nextMs, s.policy.cooldownMaxMs) };
		}
	};
	const blocked = (s: Source) => {
		load();
		return s.cooldown.blockedUntil > now();
	};
	const refuse = (s: Source, res: Response | undefined) => {
		s.refusals += 1;
		load();
		// Searches already under way see the same block: it counts once.
		if (s.cooldown.blockedUntil <= now()) {
			const pause = Math.max(s.cooldown.nextMs, Math.min(retryAfterMs(res, now()) ?? 0, s.policy.cooldownMaxMs));
			s.cooldown = { blockedUntil: now() + pause, nextMs: Math.min(pause * 2, s.policy.cooldownMaxMs) };
			share(s.id, s.cooldown);
		}
	};
	const accepted = (s: Source) => {
		load();
		if (s.cooldown.nextMs !== s.policy.cooldownMs && s.cooldown.blockedUntil <= now()) {
			s.cooldown = { blockedUntil: 0, nextMs: s.policy.cooldownMs };
			share(s.id, s.cooldown);
		}
	};

	/** The headers a browser sends with the form on `origin`'s own page. */
	const formHeaders = (origin: string): Record<string, string> => ({
		"user-agent": USER_AGENT,
		accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
		"accept-language": "en-US,en;q=0.9",
		"upgrade-insecure-requests": "1",
		"sec-fetch-dest": "document",
		"sec-fetch-mode": "navigate",
		"sec-fetch-site": "same-origin",
		"sec-fetch-user": "?1",
		referer: `${origin}/`,
		origin,
		"content-type": "application/x-www-form-urlencoded",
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

	/** One request in the source's turn, with one retry after a pause for a timeout, a network or a server error. */
	async function ask(
		s: Source,
		url: string,
		init: RequestInit,
		signal: AbortSignal | undefined,
	): Promise<Page | { failure: unknown } | { busy: true }> {
		const latest = now() + WAIT_MAX_MS;
		let failure: unknown;
		for (let attempt = 0; attempt < 2; attempt++) {
			// A search before this one may have been refused while this one waited.
			if (!(await s.pacer.turn(latest, signal)) || blocked(s)) return attempt === 0 ? { busy: true } : { failure };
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
		const page = await ask(
			s,
			DDG_HTML_URL,
			{
				method: "POST",
				headers: formHeaders("https://html.duckduckgo.com"),
				body,
			},
			signal,
		);
		if (!("res" in page)) return page;
		if (ddgLooksBlocked(page.status, page.body)) {
			refuse(s, page.res);
			return { refused: true };
		}
		const results = parseDdgHtml(page.body);
		if (results.length === 0 && !ddgSaysNoResults(page.body))
			return { failure: new Error("DuckDuckGo answered a page with no results to read") };
		accepted(s);
		return { results };
	}

	async function exa(s: Source, query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const key = exaKey()?.trim();
		const init = {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				...(key ? { "x-api-key": key } : {}),
			},
			body: exaRequest(query, 10),
		};
		let page = await ask(s, EXA_MCP_URL, init, signal);
		// The per-second limit asks for about a second, which is waited out; the daily one asks for hours.
		for (let retries = 0; "res" in page && page.status === 429; retries++) {
			const wait = retryAfterMs(page.res, now());
			if (retries >= EXA_RETRIES || wait === undefined || wait > EXA_WAIT_MAX_MS) break;
			await sleep(wait + Math.floor(random() * 250));
			if (signal?.aborted) throw new SearchUnavailable(CANCELLED_MESSAGE, "cancelled");
			page = await ask(s, EXA_MCP_URL, init, signal);
		}
		if (!("res" in page)) return page;
		if (page.status === 429 || page.status === 403) {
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
		return answer;
	}

	const run: Record<SourceId, (s: Source, query: string, signal: AbortSignal | undefined) => Promise<Outcome>> = {
		duckduckgo,
		exa,
	};

	return {
		async search({ query: asked, maxResults = 8 }, signal) {
			const query = asked.trim().slice(0, QUERY_MAX);
			const key = queryKey(query);
			const hit = cache.get(key);
			const shown = (answer: Omit<SearchAnswer, "cached">, cached: boolean): SearchAnswer => ({
				...answer,
				results: answer.results.slice(0, maxResults),
				cached,
			});
			if (hit !== undefined && now() - hit.at < CACHE_MS) return shown(hit.answer, true);
			let limited = false;
			for (const s of sources) {
				// Asked again too soon: that only extends a block.
				if (blocked(s)) {
					limited = true;
					continue;
				}
				const outcome = await run[s.id](s, query, signal);
				if ("refused" in outcome || "busy" in outcome) {
					limited = true;
					continue;
				}
				if ("failure" in outcome) continue;
				const { results, note } = outcome;
				const answer = { source: s.id, results, ...(note === undefined ? {} : { note }) };
				cache.set(key, { at: now(), answer });
				if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
				return shown(answer, false);
			}
			throw limited
				? new SearchUnavailable(LIMITED_MESSAGE, "limited")
				: new SearchUnavailable(UNREACHABLE_MESSAGE, "unreachable");
		},
		status() {
			load();
			const of = (s: Source): SourceStatus => ({
				refusals: s.refusals,
				blockedForMs: Math.max(0, s.cooldown.blockedUntil - now()),
				nextCooldownMs: s.cooldown.nextMs,
			});
			const [d, e] = sources as [Source, Source];
			return { duckduckgo: of(d), exa: of(e), cached: cache.size };
		},
	};
}
