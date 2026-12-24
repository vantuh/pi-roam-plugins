// The web search against a mocked, rate-limited web: spaced requests, a cache, a cooldown that doubles, Bing and Exa
// as the next sources, and one message telling the model not to retry when every source refuses. Ported from Strata's
// `tests/web-search.test.mjs` (MIT, github.com/Niko1221/Strata).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bingLooksBlocked, bingTarget, parseBing } from "../bing.ts";
import { ddgTarget, parseDdgHtml, parseDdgLite } from "../ddg.ts";
import { parseExa } from "../exa.ts";
import { createWebSearch, LIMITED_MESSAGE, SearchUnavailable, UNREACHABLE_MESSAGE } from "../search.ts";

const BING = readFileSync(new URL("./fixtures/bing-results.html", import.meta.url), "utf8");
const DDG = `<div class="result results_links"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fddg.example%2Fa&amp;rut=x">DDG &amp; one</a></h2>
<a class="result__snippet" href="x">First <b>snippet</b></a></div>
<div class="result result--ad"><h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fad.example%2F">An ad</a></h2></div>
<div class="result"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fddg.example%2Fb">DDG two</a></h2></div>`;
const LITE = `<table><tr><td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Flite.example%2F" class='result-link'>Lite one</a></td></tr>
<tr><td class='result-snippet'>Lite snippet</td></tr></table>`;
const ANOMALY = '<html><body><div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too.</div></body></html>';
const EXA_OK = `event: message\ndata: ${JSON.stringify({
	jsonrpc: "2.0",
	id: 1,
	result: {
		content: [
			{
				type: "text",
				text: "Title: Exa one\nURL: https://exa.example/1\nPublished: N/A\nText: Some text\nover lines\n\n---\n\nTitle: Exa two\nURL: https://exa.example/2\nHighlights:\nA highlight",
			},
		],
	},
})}\n\n`;
const EXA_LIMITED = `event: message\ndata: ${JSON.stringify({
	jsonrpc: "2.0",
	id: 1,
	result: {
		_meta: { "ai.exa/rateLimited": true },
		content: [{ type: "text", text: "You've hit Exa's free MCP rate limit." }],
		isError: true,
	},
})}\n\n`;

type Call = { url: string; method: string; at: number; headers: Record<string, string> };

/** A fake clock whose sleep moves time, and a fake web: `script(call, n)` decides each answer. */
function world(script: (call: Call, n: number) => Response | Error, exaKey?: string) {
	let t = 5_000_000;
	const calls: Call[] = [];
	const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
		const call = {
			url: String(url),
			method: init?.method ?? "GET",
			at: t,
			headers: (init?.headers ?? {}) as Record<string, string>,
		};
		calls.push(call);
		const out = script(call, calls.length);
		if (out instanceof Error) throw out;
		return out;
	}) as typeof globalThis.fetch;
	const search = createWebSearch({
		fetch,
		now: () => t,
		sleep: async (ms) => {
			t += ms;
		},
		random: () => 0.5,
		exaKey: () => exaKey,
	});
	return {
		search,
		calls,
		advance: (ms: number) => {
			t += ms;
		},
		hostCalls: (host: string) => calls.filter((c) => c.url.includes(host)),
	};
}
const page = (body: string, status = 200, headers: Record<string, string> = {}) =>
	new Response(body, { status, headers });
const duck = (url: string) => /duckduckgo\.com/.test(url);
const exa = (url: string) => /mcp\.exa\.ai/.test(url);
const failure = (e: unknown) => (e instanceof SearchUnavailable ? e.failure : `not a SearchUnavailable: ${e}`);

test("DuckDuckGo's HTML page: real addresses, decoded titles and snippets, ads left out; the lite page too", () => {
	assert.deepEqual(parseDdgHtml(DDG), [
		{ url: "https://ddg.example/a", title: "DDG & one", snippet: "First snippet" },
		{ url: "https://ddg.example/b", title: "DDG two" },
	]);
	assert.deepEqual(parseDdgLite(LITE), [{ url: "https://lite.example/", title: "Lite one", snippet: "Lite snippet" }]);
	assert.equal(ddgTarget("https://duckduckgo.com/about"), undefined);
	assert.equal(ddgTarget("https://example.org/x"), "https://example.org/x");
});

test("requests to one source are spaced 2.5 s or more apart, never in a burst", async () => {
	const w = world(() => page(DDG));
	for (const q of ["one", "two", "three", "four"]) await w.search.search({ query: q });
	const at = w.calls.map((c) => c.at);
	assert.equal(at.length, 4);
	for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! >= 2500, `gap ${i}: ${at[i]! - at[i - 1]!} ms`);
});

test("the request looks like the page's own form post: browser headers, Referer, Origin", async () => {
	const w = world(() => page(DDG));
	await w.search.search({ query: "pi roam" });
	const [c] = w.calls;
	assert.equal(c!.method, "POST");
	assert.match(c!.headers["user-agent"]!, /Mozilla\/5\.0 .*Chrome\/\d+/);
	assert.equal(c!.headers.referer, "https://html.duckduckgo.com/");
	assert.equal(c!.headers.origin, "https://html.duckduckgo.com");
	assert.equal(c!.headers["sec-fetch-mode"], "navigate");
});

test("the HTML page with no results is followed by the lite page", async () => {
	const w = world((call) => page(call.url.includes("lite.") ? LITE : "<html><body>nothing</body></html>"));
	const answer = await w.search.search({ query: "q" });
	assert.equal(answer.source, "duckduckgo");
	assert.equal(answer.results[0]!.url, "https://lite.example/");
	assert.equal(w.calls.length, 2);
});

test("the same question is answered from the cache, even while DuckDuckGo refuses, for 30 minutes", async () => {
	let refuse = false;
	const w = world((call) => (duck(call.url) ? (refuse ? page(ANOMALY, 202) : page(DDG)) : page(BING)));
	const a = await w.search.search({ query: "Pi  Roam" });
	assert.equal(a.results.length, 2);
	refuse = true;
	const b = await w.search.search({ query: "pi roam" });
	assert.deepEqual(b.results, a.results);
	assert.equal(b.cached, true);
	assert.equal(w.calls.length, 1, "no second request");
	w.advance(31 * 60_000);
	await w.search.search({ query: "pi roam" });
	assert.ok(w.calls.length > 1, "asked again once the cache is 30 minutes old");
});

test("DuckDuckGo refuses (202): Bing answers, DuckDuckGo is left alone for a minute, its lite page is not tried", async () => {
	const w = world((call) => (duck(call.url) ? page(ANOMALY, 202) : page(BING)));
	const first = await w.search.search({ query: "node release notes", maxResults: 3 });
	assert.equal(first.source, "bing");
	assert.equal(first.results.length, 3);
	assert.equal(first.results[0]!.url, "https://github.com/Niko1221/Strata");
	assert.equal(w.hostCalls("html.duckduckgo.com").length, 1);
	assert.equal(w.hostCalls("lite.duckduckgo.com").length, 0, "a refusal is not followed by the lite page");
	await w.search.search({ query: "another question" });
	assert.equal(w.hostCalls("duckduckgo.com").length, 1, "no request to DuckDuckGo during the cooldown");
	assert.equal(w.hostCalls("bing.com").length, 2);
	assert.ok(w.search.status().duckduckgo.blockedForMs > 0);
	w.advance(61_000);
	await w.search.search({ query: "a third question" });
	assert.equal(w.hostCalls("html.duckduckgo.com").length, 2, "one probe after the cooldown");
});

test("DuckDuckGo and Bing refuse: Exa answers, with the key when one is set", async () => {
	const w = world(
		(call) => (exa(call.url) ? page(EXA_OK) : duck(call.url) ? page(ANOMALY, 202) : page("captcha", 429)),
		"k-123",
	);
	const answer = await w.search.search({ query: "q" });
	assert.equal(answer.source, "exa");
	assert.deepEqual(answer.results, [
		{ url: "https://exa.example/1", title: "Exa one", snippet: "Some text over lines" },
		{ url: "https://exa.example/2", title: "Exa two", snippet: "A highlight" },
	]);
	const call = w.hostCalls("mcp.exa.ai")[0]!;
	assert.equal(call.method, "POST");
	assert.equal(call.headers["x-api-key"], "k-123");
});

test("every source refuses: the model is told not to retry; later searches make no request at all", async () => {
	const w = world((call) =>
		exa(call.url) ? page(EXA_LIMITED) : duck(call.url) ? page(ANOMALY, 202) : page("<html>captcha</html>", 429),
	);
	const error = await w.search.search({ query: "hello world" }).catch((e: unknown) => e);
	assert.equal(failure(error), "limited");
	assert.equal((error as Error).message, LIMITED_MESSAGE);
	assert.match(LIMITED_MESSAGE, /Do not retry this search/);
	const used = w.calls.length;
	assert.equal(used, 3, "one request per source, nothing more");
	for (const q of ["again", "and again", "once more"]) {
		const e = await w.search.search({ query: q }).catch((x: unknown) => x);
		assert.equal(failure(e), "limited", q);
	}
	assert.equal(w.calls.length, used, "a model that keeps asking does not extend the block");
});

test("the cooldown doubles each time a source refuses again, and a Retry-After header is honoured", async () => {
	const refusing = (call: Call) =>
		exa(call.url) ? page(EXA_LIMITED) : duck(call.url) ? page(ANOMALY, 202) : page("<html>captcha</html>", 429);
	const w = world(refusing);
	await w.search.search({ query: "q1" }).catch(() => {});
	const first = w.search.status().duckduckgo.blockedForMs;
	assert.ok(first > 55_000 && first <= 60_000, `first cooldown ${first}`);
	w.advance(61_000);
	await w.search.search({ query: "q2" }).catch(() => {});
	const second = w.search.status().duckduckgo.blockedForMs;
	assert.ok(second > 115_000 && second <= 120_000, `second cooldown ${second}`);
	const r = world((call) =>
		duck(call.url)
			? page(ANOMALY, 429, { "retry-after": "300" })
			: exa(call.url)
				? page(EXA_LIMITED)
				: page("x", 429),
	);
	await r.search.search({ query: "x" }).catch(() => {});
	assert.ok(r.search.status().duckduckgo.blockedForMs > 295_000, "Retry-After: 300");
});

test("a recovered source resets its cooldown", async () => {
	let refuse = true;
	const w = world((call) =>
		duck(call.url) ? (refuse ? page(ANOMALY, 202) : page(DDG)) : exa(call.url) ? page(EXA_LIMITED) : page("x", 429),
	);
	await w.search.search({ query: "a" }).catch(() => {});
	w.advance(61_000);
	refuse = false;
	assert.equal((await w.search.search({ query: "b" })).results[0]!.url, "https://ddg.example/a");
	assert.equal(w.search.status().duckduckgo.strikes, 0);
	assert.equal(w.search.status().duckduckgo.blockedForMs, 0);
});

test("a server error gets one retry; two failures move on; nothing reachable says so", async () => {
	let n = 0;
	const flaky = world((call) => (duck(call.url) ? (++n === 1 ? page("oops", 503) : page(DDG)) : page(BING)));
	assert.equal((await flaky.search.search({ query: "q" })).results[0]!.url, "https://ddg.example/a");
	assert.equal(flaky.hostCalls("duckduckgo.com").length, 2);
	const down = world((call) => (duck(call.url) ? new TypeError("fetch failed") : page(BING)));
	assert.equal((await down.search.search({ query: "q" })).source, "bing");
	const none = world(() => new TypeError("fetch failed"));
	const e = await none.search.search({ query: "q" }).catch((x: unknown) => x);
	assert.equal(failure(e), "unreachable");
	assert.equal((e as Error).message, UNREACHABLE_MESSAGE);
});

test("a search with no hits is an answer; a cancelled search is cancelled", async () => {
	const w = world(() => page("<html><body>No results found.</body></html>"));
	const empty = await w.search.search({ query: "zzzz qqqq" });
	assert.deepEqual([empty.source, empty.results], ["duckduckgo", []]);
	const ctrl = new AbortController();
	ctrl.abort();
	const e = await w.search.search({ query: "later" }, ctrl.signal).catch((x: unknown) => x);
	assert.equal(failure(e), "cancelled");
});

test("too many searches in a minute are held back here, not sent to the sources", async () => {
	const w = world(() => page(DDG));
	let held: unknown;
	for (let i = 0; i < 12 && held === undefined; i++)
		held = await w.search.search({ query: `question ${i}` }).then(
			() => undefined,
			(e: unknown) => e,
		);
	assert.equal(failure(held), "limited");
	assert.ok(w.hostCalls("duckduckgo.com").length <= 8);
});

test("Bing: the saved result page is read (redirects decoded, snippets kept); a challenge page is a refusal", () => {
	const rows = parseBing(BING);
	assert.equal(rows.length, 5);
	assert.ok(rows.every((r) => /^https:\/\//.test(r.url) && !r.url.includes("bing.com")));
	assert.equal(rows[1]!.url, "https://github.com/Niko1221/Strata/releases");
	assert.ok(rows[0]!.snippet!.length > 20);
	assert.equal(
		bingTarget("https://www.bing.com/ck/a?!&&p=1&u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9hP3g9MQ&ntb=1"),
		"https://example.com/a?x=1",
	);
	assert.equal(bingTarget("https://www.bing.com/images/search?q=x"), undefined);
	assert.equal(bingTarget("https://example.org/direct"), "https://example.org/direct");
	assert.equal(bingLooksBlocked(429, ""), true);
	assert.equal(bingLooksBlocked(200, "<html><form>captcha</form></html>"), true);
	assert.equal(bingLooksBlocked(200, BING), false);
});

test("Exa: plain JSON, a limit, an RPC error", () => {
	const json = JSON.stringify({
		jsonrpc: "2.0",
		id: 1,
		result: {
			content: [{ type: "text", text: JSON.stringify({ results: [{ url: "https://j.example/", title: "J" }] }) }],
		},
	});
	assert.deepEqual(parseExa(json), { kind: "results", results: [{ url: "https://j.example/", title: "J" }] });
	assert.equal(parseExa(EXA_LIMITED).kind, "limited");
	assert.deepEqual(parseExa(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -1, message: "bad" } })), {
		kind: "error",
		text: "bad",
	});
});
