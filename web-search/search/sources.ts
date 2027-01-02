// One search asked of one source, in the source's turn (`budget.ts`): the request it gets, a retry where that helps, and
// what its answer means: results, a refusal that starts its cooldown, or a failure.

import { USER_AGENT } from "../user-agent.ts";
import { type Budget, type Clock, retryAfterMs, WAIT_MAX_MS } from "./budget.ts";
import { DDG_HTML_URL, ddgLooksBlocked, ddgSaysNoResults, parseDdgHtml } from "./ddg.ts";
import { EXA_MCP_URL, exaRequest, parseExa } from "./exa.ts";
import { cancelled, type SearchResult, type SourceId } from "./results.ts";

const TIMEOUT_MS = 15_000;
const RETRY_PAUSE_MS = 1500;
/** Exa's per-second limit: a 429 asking to wait this long or less is waited out, `EXA_RETRIES` times at most. */
const EXA_WAIT_MAX_MS = 5000;
const EXA_RETRIES = 2;

/** What one source came to: results, a refusal, its budget spent for now, or a failure to reach or read it. */
type Outcome =
	| { readonly results: SearchResult[]; readonly note?: string }
	| { readonly refused: true }
	| { readonly busy: true }
	| { readonly failure: unknown };

type Page = { readonly res: Response; readonly status: number; readonly body: string };

type Ask = (query: string, signal: AbortSignal | undefined) => Promise<Outcome>;

export function createSources(
	fetchImpl: typeof globalThis.fetch,
	{ now, sleep, random }: Clock,
	budgets: Record<SourceId, Budget>,
	exaKey: () => string | undefined,
): Record<SourceId, Ask> {
	async function duckduckgo(query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const budget = budgets.duckduckgo;
		const body = new URLSearchParams({ q: query, b: "", kl: "wt-wt", df: "" }).toString();
		const page = await ask(budget, DDG_HTML_URL, { method: "POST", headers: DDG_HEADERS, body }, signal);
		if (!("res" in page)) return page;
		if (ddgLooksBlocked(page.status, page.body)) {
			budget.refused(page.res);
			return { refused: true };
		}
		const results = parseDdgHtml(page.body);
		if (results.length === 0 && !ddgSaysNoResults(page.body))
			return { failure: new Error("DuckDuckGo answered a page with no results to read") };
		budget.accepted();
		return { results };
	}

	async function exa(query: string, signal: AbortSignal | undefined): Promise<Outcome> {
		const budget = budgets.exa;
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
		let page = await ask(budget, EXA_MCP_URL, init, signal);
		// The per-second limit asks for about a second, which is waited out; the daily one asks for hours.
		for (let retries = 0; "res" in page && page.status === 429; retries++) {
			const wait = retryAfterMs(page.res, now());
			if (retries >= EXA_RETRIES || wait === undefined || wait > EXA_WAIT_MAX_MS) break;
			await sleep(wait + Math.floor(random() * 250));
			if (signal?.aborted) throw cancelled();
			page = await ask(budget, EXA_MCP_URL, init, signal);
		}
		if (!("res" in page)) return page;
		if (page.status === 429 || page.status === 403) {
			budget.refused(page.res);
			return { refused: true };
		}
		if (page.status >= 400) return { failure: new Error(`Exa: HTTP ${page.status}`) };
		const answer = parseExa(page.body);
		if (answer.kind === "limited") {
			budget.refused(page.res);
			return { refused: true };
		}
		if (answer.kind === "error") return { failure: new Error(`Exa: ${answer.text}`) };
		budget.accepted();
		return answer;
	}

	/** One request in the source's turn, with one retry after a pause for a timeout, a network or a server error. */
	async function ask(
		budget: Budget,
		url: string,
		init: RequestInit,
		signal: AbortSignal | undefined,
	): Promise<Page | { failure: unknown } | { busy: true }> {
		const latest = now() + WAIT_MAX_MS;
		let failure: unknown;
		for (let attempt = 0; attempt < 2; attempt++) {
			// A search before this one may have been refused while this one waited.
			if (!(await budget.turn(latest, signal)) || budget.blocked())
				return attempt === 0 ? { busy: true } : { failure };
			try {
				const page = await get(url, init, signal);
				if (page.status < 500 || page.status > 599) return page;
				failure = new Error(`HTTP ${page.status}`);
			} catch (error) {
				if (signal?.aborted) throw cancelled({ cause: error });
				failure = error;
			}
			if (attempt === 0) await sleep(RETRY_PAUSE_MS + Math.floor(random() * 1000));
		}
		return { failure };
	}

	async function get(url: string, init: RequestInit, signal: AbortSignal | undefined): Promise<Page> {
		const timeout = AbortSignal.timeout(TIMEOUT_MS);
		const res = await fetchImpl(url, {
			redirect: "follow",
			...init,
			signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
		});
		return { res, status: res.status, body: await res.text() };
	}

	return { duckduckgo, exa };
}

const DDG_ORIGIN = new URL(DDG_HTML_URL).origin;

/** The headers a browser sends with the form on DuckDuckGo's own page. */
const DDG_HEADERS: Readonly<Record<string, string>> = {
	"user-agent": USER_AGENT,
	accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
	"accept-language": "en-US,en;q=0.9",
	"upgrade-insecure-requests": "1",
	"sec-fetch-dest": "document",
	"sec-fetch-mode": "navigate",
	"sec-fetch-site": "same-origin",
	"sec-fetch-user": "?1",
	referer: `${DDG_ORIGIN}/`,
	origin: DDG_ORIGIN,
	"content-type": "application/x-www-form-urlencoded",
};
