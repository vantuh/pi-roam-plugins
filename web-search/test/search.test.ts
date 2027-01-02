// The web search against a mocked, rate-limited web: spaced requests, a cache, a cooldown that doubles, Exa as
// the next source, and one message telling the model not to retry when every source refuses. Ported from Strata's
// `tests/web-search.test.mjs` (MIT, github.com/Niko1221/Strata).

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ddgLooksBlocked, ddgSaysNoResults, ddgTarget, parseDdgHtml } from "../search/ddg.ts";
import { parseExa } from "../search/exa.ts";
import { SearchUnavailable } from "../search/results.ts";
import { createWebSearch, LIMITED_MESSAGE, UNREACHABLE_MESSAGE } from "../search/search.ts";

const DDG = `<div class="result results_links"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fddg.example%2Fa&amp;rut=x">DDG &amp; one</a></h2>
<a class="result__snippet" href="x">First <b>snippet</b></a></div>
<div class="result result--ad"><h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fad.example%2F">An ad</a></h2></div>
<div class="result"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fddg.example%2Fb">DDG two</a></h2></div>`;
/** The part that says so in DuckDuckGo's page for a query it finds nothing for, as sent on 2026-12-29. */
const noResults = (query: string) => `<input class="search__input" name="q" type="text" value="&quot;${query}&quot;">
<div class="result results_links results_links_deep web-result result--no-result"><div class="links_main links_deep result__body">
<div class="no-results__container result__title"><span class='no-results'><div class="no-results__message">
<h1>No results found for <strong>&quot;${query}&quot;</strong></h1></div></span></div></div></div>`;
const ANOMALY = '<html><body><div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too.</div></body></html>';
/** Exa's answer as it sends it: one server-sent event. */
const exaSays = (text: string, more: object = {}) =>
	`event: message\ndata: ${JSON.stringify({ result: { ...more, content: [{ type: "text", text }] }, jsonrpc: "2.0", id: 1 })}\n\n`;
const EXA_TWO =
	"Title: Exa one\nURL: https://exa.example/1\nPublished: N/A\nText: Some text\nover lines\n\n---\n\nTitle: Exa two\nURL: https://exa.example/2\nHighlights:\nA highlight";
const EXA_OK = exaSays(EXA_TWO);
/** The free rate's refusal: HTTP 200, and no `isError` (as in nicobailon/pi-web-access#638). */
const EXA_LIMITED = exaSays(
	"You've hit Exa's free MCP rate limit. To continue using without limits, create your key.",
	{
		_meta: { "ai.exa/rateLimited": true },
	},
);

type Call = { url: string; method: string; at: number; headers: Record<string, string> };

const MINUTE = 60_000;

/** A fake clock whose sleep moves time, and a fake web: `script(call, n)` decides each answer. */
function world(
	script: (call: Call, n: number) => Response | Error,
	{ exaKey, statePath = null, clock }: { exaKey?: string; statePath?: string | null; clock?: { t: number } } = {},
) {
	const time = clock ?? { t: 5_000_000 };
	const calls: Call[] = [];
	const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
		const call = {
			url: String(url),
			method: init?.method ?? "GET",
			at: time.t,
			headers: (init?.headers ?? {}) as Record<string, string>,
		};
		calls.push(call);
		const out = script(call, calls.length);
		if (out instanceof Error) throw out;
		return out;
	}) as typeof globalThis.fetch;
	// Time moves to whoever wakes next, once all others wait too: searches at once wait side by side, as in life.
	const sleepers: { at: number; wake: () => void }[] = [];
	const wakeNext = () => {
		const next = sleepers.sort((a, b) => a.at - b.at).shift()!;
		time.t = Math.max(time.t, next.at);
		next.wake();
	};
	const search = createWebSearch({
		fetch,
		now: () => time.t,
		sleep: (ms) =>
			new Promise((wake) => {
				sleepers.push({ at: time.t + ms, wake });
				setImmediate(wakeNext);
			}),
		random: () => 0.5,
		exaKey: () => exaKey,
		statePath,
	});
	return {
		search,
		calls,
		now: () => time.t,
		advance: (ms: number) => {
			time.t += ms;
		},
		hostCalls: (host: string) => calls.filter((c) => c.url.includes(host)),
	};
}
const page = (body: string, status = 200, headers: Record<string, string> = {}) =>
	new Response(body, { status, headers });
const duck = (url: string) => /duckduckgo\.com/.test(url);
const exa = (url: string) => /mcp\.exa\.ai/.test(url);
const failure = (e: unknown) => (e instanceof SearchUnavailable ? e.failure : `not a SearchUnavailable: ${e}`);
/** Both sources refusing: DuckDuckGo's bot check, Exa's rate limit. */
const refusing = (call: Call) => (duck(call.url) ? page(ANOMALY, 202) : page(EXA_LIMITED));

test("DuckDuckGo's HTML page: real addresses, decoded titles and snippets, ads left out; its no-results page", () => {
	assert.deepEqual(parseDdgHtml(DDG), [
		{ url: "https://ddg.example/a", title: "DDG & one", snippet: "First snippet" },
		{ url: "https://ddg.example/b", title: "DDG two" },
	]);
	assert.equal(ddgTarget("https://duckduckgo.com/about"), undefined);
	assert.equal(ddgTarget("https://example.org/x"), "https://example.org/x");
	assert.equal(ddgSaysNoResults(noResults("zzz")), true);
	assert.equal(ddgSaysNoResults(DDG), false);
	assert.equal(ddgLooksBlocked(200, ANOMALY), true);
	assert.equal(ddgLooksBlocked(200, "<html>Unusual traffic from your network</html>"), true);
	assert.equal(ddgLooksBlocked(200, noResults("qzxv captcha")), false, "the word is the query's own");
});

test("DuckDuckGo is asked 10 s or more apart, never in a burst", async () => {
	const w = world(() => page(DDG));
	for (const q of ["one", "two", "three", "four"]) await w.search.search({ query: q });
	const at = w.calls.map((c) => c.at);
	assert.equal(at.length, 4);
	for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! >= 10_000, `gap ${i}: ${at[i]! - at[i - 1]!} ms`);
});

test("past 10 DuckDuckGo searches in 10 minutes the next go to Exa instead of waiting", async () => {
	const w = world((call) => (duck(call.url) ? page(DDG) : page(EXA_OK)));
	const sources: string[] = [];
	for (let i = 0; i < 14; i++) sources.push((await w.search.search({ query: `question ${i}` })).source);
	assert.equal(w.hostCalls("duckduckgo.com").length, 10);
	assert.deepEqual(sources.slice(10), ["exa", "exa", "exa", "exa"]);
	w.advance(10 * MINUTE);
	assert.equal((await w.search.search({ query: "later" })).source, "duckduckgo", "the window moved on");
});

test("eight searches at once: two wait their turn at DuckDuckGo, the others go to Exa at once", async () => {
	const w = world((call) => (duck(call.url) ? page(DDG) : page(EXA_OK)));
	const start = w.now();
	const answers = await Promise.all(Array.from({ length: 8 }, (_, i) => w.search.search({ query: `question ${i}` })));
	assert.deepEqual(
		answers.map((a) => a.source),
		["duckduckgo", "duckduckgo", "exa", "exa", "exa", "exa", "exa", "exa"],
	);
	const waits = (host: string) => w.hostCalls(host).map((c) => (c.at - start) / 1000);
	assert.deepEqual(waits("duckduckgo.com"), [0, 10.75]);
	assert.deepEqual(waits("mcp.exa.ai"), [0, 1.25, 2.5, 3.75, 5, 6.25]);
});

test("a search that waits for DuckDuckGo's turn while another is refused goes to Exa without asking", async () => {
	const w = world((call) => (duck(call.url) ? page(ANOMALY, 202) : page(EXA_OK)));
	const both = await Promise.all(["one", "two"].map((query) => w.search.search({ query })));
	assert.deepEqual([both[0]!.source, both[1]!.source], ["exa", "exa"]);
	assert.equal(w.hostCalls("duckduckgo.com").length, 1);
});

test("a cancelled search gives its turn back", async () => {
	const w = world(() => page(DDG));
	const ctrl = new AbortController();
	await w.search.search({ query: "one" });
	const start = w.now();
	const waiting = w.search.search({ query: "two" }, ctrl.signal).catch(failure);
	ctrl.abort();
	assert.equal(await waiting, "cancelled");
	await w.search.search({ query: "three" });
	assert.deepEqual(
		w.calls.map((c) => c.at - start),
		[0, 10_750],
	);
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

test("a no-results page is an answer; a page with nothing to read is Exa's turn", async () => {
	const none = world(() => page(noResults("zzzz qqqq")));
	const empty = await none.search.search({ query: "zzzz qqqq" });
	assert.deepEqual([empty.source, empty.results, none.calls.length], ["duckduckgo", [], 1]);
	const changed = world((call) => (duck(call.url) ? page("<html><body>a new layout</body></html>") : page(EXA_OK)));
	assert.equal((await changed.search.search({ query: "q" })).source, "exa");
	assert.equal(changed.search.status().duckduckgo.blockedForMs, 0, "no cooldown: it did not refuse");
});

test("the same question is answered from the cache, even while DuckDuckGo refuses, for 30 minutes", async () => {
	let refuse = false;
	const w = world((call) => (duck(call.url) ? (refuse ? page(ANOMALY, 202) : page(DDG)) : page(EXA_OK)));
	const a = await w.search.search({ query: "Pi  Roam" });
	assert.equal(a.results.length, 2);
	refuse = true;
	const b = await w.search.search({ query: "pi roam" });
	assert.deepEqual(b.results, a.results);
	assert.equal(b.cached, true);
	assert.equal(w.calls.length, 1, "no second request");
	w.advance(31 * MINUTE);
	await w.search.search({ query: "pi roam" });
	assert.ok(w.calls.length > 1, "asked again once the cache is 30 minutes old");
});

test("DuckDuckGo's bot check: Exa answers, and DuckDuckGo gets no request for 30 minutes", async () => {
	const w = world((call) => (duck(call.url) ? page(ANOMALY, 202) : page(EXA_OK)));
	const first = await w.search.search({ query: "node release notes", maxResults: 1 });
	assert.equal(first.source, "exa");
	assert.deepEqual(first.results, [
		{ url: "https://exa.example/1", title: "Exa one", snippet: "Some text over lines" },
	]);
	assert.equal(w.hostCalls("duckduckgo.com").length, 1);
	w.advance(20 * MINUTE);
	await w.search.search({ query: "another question" });
	assert.equal(w.hostCalls("duckduckgo.com").length, 1, "no request to DuckDuckGo during the cooldown");
	w.advance(11 * MINUTE);
	await w.search.search({ query: "a third question" });
	assert.equal(w.hostCalls("duckduckgo.com").length, 2, "one probe after the cooldown");
});

test("the cooldown doubles each time a source refuses again, up to its cap; a success resets it", async () => {
	let refuse = true;
	const w = world((call) => (refuse ? refusing(call) : duck(call.url) ? page(DDG) : page(EXA_OK)));
	const pauses: number[] = [];
	for (let i = 0; i < 4; i++) {
		await w.search.search({ query: `q${i}` }).catch(() => {});
		const { blockedForMs } = w.search.status().duckduckgo;
		pauses.push(Math.round(blockedForMs / MINUTE));
		w.advance(blockedForMs + 1);
	}
	assert.deepEqual(pauses, [30, 60, 120, 120]);
	refuse = false;
	assert.equal((await w.search.search({ query: "fine" })).source, "duckduckgo");
	assert.equal(w.search.status().duckduckgo.nextCooldownMs, 30 * MINUTE);
});

test("Exa: a 429 asking for a second is waited out; one asking for longer is a refusal with its Retry-After", async () => {
	let n = 0;
	const short = world((call) =>
		exa(call.url) ? (++n === 1 ? page("slow down", 429, { "retry-after": "1" }) : page(EXA_OK)) : page(ANOMALY, 202),
	);
	assert.equal((await short.search.search({ query: "q" })).source, "exa");
	assert.equal(short.hostCalls("mcp.exa.ai").length, 2);
	const long = world((call) => (exa(call.url) ? page("tomorrow", 429, { "retry-after": "300" }) : page(ANOMALY, 202)));
	assert.equal(failure(await long.search.search({ query: "q" }).catch((e: unknown) => e)), "limited");
	assert.equal(long.hostCalls("mcp.exa.ai").length, 1, "an hour-long wait is not sat out");
	assert.equal(Math.round(long.search.status().exa.blockedForMs / 1000), 300);
});

test("Exa is asked with the key when one is set", async () => {
	const w = world((call) => (exa(call.url) ? page(EXA_OK) : page(ANOMALY, 202)), { exaKey: "k-123" });
	const answer = await w.search.search({ query: "q" });
	assert.equal(answer.source, "exa");
	assert.deepEqual(answer.results, [
		{ url: "https://exa.example/1", title: "Exa one", snippet: "Some text over lines" },
		{ url: "https://exa.example/2", title: "Exa two", snippet: "A highlight" },
	]);
	assert.equal(w.hostCalls("mcp.exa.ai")[0]!.headers["x-api-key"], "k-123");
});

test("Exa's 403 is a refusal; what Exa changed about the query reaches the answer, also from the cache", async () => {
	const refused = world((call) => (duck(call.url) ? page(ANOMALY, 202) : page("no keyless access here", 403)));
	assert.equal(await refused.search.search({ query: "q" }).catch(failure), "limited");
	assert.equal(refused.search.status().exa.blockedForMs, MINUTE);
	const changed = world((call) =>
		duck(call.url) ? page(ANOMALY, 202) : page(exaSays(`Note: dropped\n\n${EXA_TWO}`)),
	);
	for (const cached of [false, true]) {
		const answer = await changed.search.search({ query: "q" });
		assert.deepEqual([answer.note, answer.cached], ["dropped", cached]);
	}
});

test("both sources refuse: the model is told not to retry; later searches make no request at all", async () => {
	const w = world(refusing);
	const error = await w.search.search({ query: "hello world" }).catch((e: unknown) => e);
	assert.equal(failure(error), "limited");
	assert.equal((error as Error).message, LIMITED_MESSAGE);
	assert.match(LIMITED_MESSAGE, /Do not retry this search/);
	const used = w.calls.length;
	assert.equal(used, 2, "one request per source, nothing more");
	for (const q of ["again", "and again", "once more"]) {
		const e = await w.search.search({ query: q }).catch((x: unknown) => x);
		assert.equal(failure(e), "limited", q);
	}
	assert.equal(w.calls.length, used, "a model that keeps asking does not extend the block");
});

test("a cooldown is shared through the state file: another process asks no blocked source", async () => {
	const dir = mkdtempSync(join(tmpdir(), "web-search-state-"));
	try {
		const statePath = join(dir, "cooldowns.json");
		const clock = { t: 5_000_000 };
		const one = world((call) => (duck(call.url) ? page(ANOMALY, 202) : page(EXA_OK)), { statePath, clock });
		await one.search.search({ query: "first" });
		const two = world((call) => (duck(call.url) ? page(DDG) : page(EXA_OK)), { statePath, clock });
		assert.equal((await two.search.search({ query: "second" })).source, "exa");
		assert.equal(two.hostCalls("duckduckgo.com").length, 0);
		assert.ok(two.search.status().duckduckgo.blockedForMs > 29 * MINUTE);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("the starts are shared through the state file: two processes have one budget; a damaged file fails no search", async () => {
	const dir = mkdtempSync(join(tmpdir(), "web-search-state-"));
	try {
		const statePath = join(dir, "cooldowns.json");
		const clock = { t: 5_000_000 };
		const script = (call: Call) => (duck(call.url) ? page(DDG) : page(EXA_OK));
		const both = [world(script, { statePath, clock }), world(script, { statePath, clock })];
		for (let i = 0; i < 14; i++) await both[i % 2]!.search.search({ query: `question ${i}` });
		const at = both.flatMap((w) => w.hostCalls("duckduckgo.com").map((c) => c.at)).sort((a, b) => a - b);
		assert.equal(at.length, 10);
		for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! >= 10_000, `gap ${i}`);

		clock.t += 10 * MINUTE;
		writeFileSync(statePath, '{"duckduckgo":{"starts":"none"}}');
		assert.equal((await both[0]!.search.search({ query: "later" })).source, "duckduckgo");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a server error gets one retry; two failures move on; nothing reachable says so", async () => {
	let n = 0;
	const flaky = world((call) => (duck(call.url) ? (++n === 1 ? page("oops", 503) : page(DDG)) : page(EXA_OK)));
	assert.equal((await flaky.search.search({ query: "q" })).results[0]!.url, "https://ddg.example/a");
	assert.equal(flaky.hostCalls("duckduckgo.com").length, 2);
	const down = world((call) => (duck(call.url) ? new TypeError("fetch failed") : page(EXA_OK)));
	assert.equal((await down.search.search({ query: "q" })).source, "exa");
	const none = world(() => new TypeError("fetch failed"));
	const e = await none.search.search({ query: "q" }).catch((x: unknown) => x);
	assert.equal(failure(e), "unreachable");
	assert.equal((e as Error).message, UNREACHABLE_MESSAGE);
});

test("a cancelled search is cancelled", async () => {
	const w = world(() => page(DDG));
	const ctrl = new AbortController();
	ctrl.abort();
	const e = await w.search.search({ query: "later" }, ctrl.signal).catch((x: unknown) => x);
	assert.equal(failure(e), "cancelled");
});

test("Exa: plain JSON, a limit, an RPC error, nothing found, an answer that can't be read, a changed query", () => {
	const json = JSON.stringify({
		jsonrpc: "2.0",
		id: 1,
		result: { content: [{ type: "text", text: "Title: J\nURL: https://j.example/" }] },
	});
	assert.deepEqual(parseExa(json), { kind: "results", results: [{ url: "https://j.example/", title: "J" }] });
	assert.equal(parseExa(EXA_LIMITED).kind, "limited");
	assert.deepEqual(parseExa(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -1, message: "bad" } })), {
		kind: "error",
		text: "bad",
	});
	const none = "No search results found. Please try a different query.";
	assert.deepEqual(parseExa(exaSays(none)), { kind: "results", results: [] });
	assert.equal(parseExa(exaSays("# A new layout\nhttps://exa.example/1")).kind, "error");
	const dropped =
		"No results matched the site restriction site:x.example in the query; these results come from a search with that restriction removed.";
	const changed = parseExa(exaSays(`Note: ${dropped}\n\n${EXA_TWO}\nNote: the page's own`));
	assert.ok(changed.kind === "results");
	assert.deepEqual([changed.results.length, changed.note], [2, dropped]);
});
