// Web search with no account: DuckDuckGo's plain result page first, then Exa's hosted MCP server (no key needed;
// `EXA_API_KEY` raises its rate). After Strata's `web-search-ddg.mjs` (MIT, github.com/Niko1221/Strata). Here: the
// sources in their order, the cache, and what the model is told when none answers. Each source is asked in `sources.ts`,
// no more often than `budget.ts` lets it.
//
// No Pi Roam imports here or in what it imports: tested alone with a fake web and a fake clock.

import { homedir } from "node:os";
import { join } from "node:path";
import { type Clock, createBudgets } from "./budget.ts";
import { type SearchResult, SearchUnavailable, SOURCES, type SourceId } from "./results.ts";
import { createSources } from "./sources.ts";

/** Where the starts and the cooldowns are kept, shared by every worker process of this user. */
const STATE_PATH = join(homedir(), ".cache", "vantuh-web-search", "cooldowns.json");

/** The same question is answered from the cache this long, so a model that repeats itself costs nothing. */
const CACHE_MS = 30 * 60_000;
const CACHE_SIZE = 120;
/** The longest query sent. */
export const QUERY_MAX = 400;

/** What the tool answers when every source refused: what happened, then what the model should do. */
export const LIMITED_MESSAGE =
	"Web search is limited right now (DuckDuckGo, Exa or both refuse, or were asked too much). Do not retry this " +
	"search: go on with what you know, or open a page you already know with web_fetch, and tell the person in one " +
	"sentence that web search was limited. Setting EXA_API_KEY for Pi raises Exa's limit.";
export const UNREACHABLE_MESSAGE =
	"The search got no answer it could use (every source failed or timed out). Do not retry this search now: go on " +
	"with what you know and say that search was unavailable.";

type SearchAnswer = {
	readonly source: SourceId;
	readonly results: readonly SearchResult[];
	/** What the source says it changed about the query. */
	readonly note?: string;
	readonly cached: boolean;
};

type SearchDeps = Partial<Clock> & {
	readonly fetch?: typeof globalThis.fetch;
	/** Exa's key, read at each search (`EXA_API_KEY` by default). */
	readonly exaKey?: () => string | undefined;
	/** The file the starts and the cooldowns are shared through (`STATE_PATH` by default); `null`: this process only. */
	readonly statePath?: string | null;
};

export type WebSearch = ReturnType<typeof createWebSearch>;

export function createWebSearch({
	fetch = globalThis.fetch,
	now = Date.now,
	sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	random = Math.random,
	exaKey = () => process.env.EXA_API_KEY,
	statePath = STATE_PATH,
}: SearchDeps = {}) {
	const clock: Clock = { now, sleep, random };
	const budgets = createBudgets(clock, statePath);
	const sources = createSources(fetch, clock, budgets, exaKey);
	const cache = new Map<string, { at: number; answer: Omit<SearchAnswer, "cached"> }>();

	return {
		async search(
			{ query: asked, maxResults = 8 }: { readonly query: string; readonly maxResults?: number },
			signal?: AbortSignal,
		): Promise<SearchAnswer> {
			const query = asked.trim().slice(0, QUERY_MAX);
			const key = query.toLowerCase().replace(/\s+/g, " ").trim();
			const hit = cache.get(key);
			const shown = (answer: Omit<SearchAnswer, "cached">, cached: boolean): SearchAnswer => ({
				...answer,
				results: answer.results.slice(0, maxResults),
				cached,
			});
			if (hit !== undefined && now() - hit.at < CACHE_MS) return shown(hit.answer, true);
			let limited = false;
			for (const source of SOURCES) {
				// Asked again too soon: that only extends a block.
				if (budgets[source].blocked()) {
					limited = true;
					continue;
				}
				const outcome = await sources[source](query, signal);
				if ("refused" in outcome || "busy" in outcome) {
					limited = true;
					continue;
				}
				if ("failure" in outcome) continue;
				const { results, note } = outcome;
				const answer = { source, results, ...(note === undefined ? {} : { note }) };
				cache.set(key, { at: now(), answer });
				if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
				return shown(answer, false);
			}
			throw limited
				? new SearchUnavailable(LIMITED_MESSAGE, "limited")
				: new SearchUnavailable(UNREACHABLE_MESSAGE, "unreachable");
		},
		/** Each source's refusals and cooldown, and the cache's size: for tests. */
		status: () => ({
			duckduckgo: budgets.duckduckgo.status(),
			exa: budgets.exa.status(),
			cached: cache.size,
		}),
	};
}
