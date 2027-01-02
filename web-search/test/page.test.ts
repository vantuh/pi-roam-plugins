// The page reader on a mocked web: the article as Markdown (and the whole body when there is none), charsets, paging
// within the output limits, refusals, and the cache that reading on uses. Cases after pi-durable-agent's
// `extensions/web-fetch/server.test.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";
import { fromHtml } from "../fetch/html-to-markdown.ts";
import { createPageReader, type Page, PageUnavailable, pageUrl } from "../fetch/page.ts";
import { CHARS_MAX, OUTPUT_LIMITS, pagePart, partText } from "../fetch/paging.ts";

const PROSE =
	"This paragraph is long enough for Readability to take the main element as the page's article and leave the " +
	"navigation, the footer and the scripts out of what the agent reads. ";

const ARTICLE = `<!doctype html><html><head><title>  Docs &amp;
  more </title><style>.x{}</style></head><body>
<nav><a href="/">Home</a> <a href="/about">About</a></nav>
<main><article>
<h1>Getting started</h1>
<p>${PROSE}Install it with <code>npm i thing</code> and read the <a href="/guide#top">guide</a>.</p>
<p>${PROSE.repeat(3)}</p>
<ul><li>First</li><li>Second</li></ul>
<pre><code>const a = 1;
  const b = 2;</code></pre>
<p><img alt="a chart" src="data:image/png;base64,${"A".repeat(500)}"></p>
<script>alert("no")</script>
</article></main>
<footer>© 2026 Footer</footer></body></html>`;

/** A fake web: `pages` by path, each a body and its headers; anything else is a 404. */
type Served = { body: BodyInit; headers?: Record<string, string>; status?: number };
function web(pages: Record<string, Served | ((accept: string) => Served)>) {
	const calls: string[] = [];
	const accepts: string[] = [];
	const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
		calls.push(String(url));
		const accept = (init?.headers as Record<string, string> | undefined)?.accept ?? "";
		accepts.push(accept);
		const entry = pages[new URL(String(url)).pathname];
		const found = typeof entry === "function" ? entry(accept) : entry;
		if (found === undefined) return new Response("no", { status: 404, statusText: "Not Found" });
		return new Response(found.body, { status: found.status ?? 200, headers: found.headers ?? {} });
	}) as typeof globalThis.fetch;
	return { fetch, calls, accepts };
}
const html = (body: BodyInit) => ({ body, headers: { "content-type": "text/html; charset=utf-8" } });

test("HTML: the article as Markdown, links absolute, code fenced, inline images as their alt, chrome left out", async () => {
	const { title, markdown } = await fromHtml(ARTICLE, "https://site.example/docs/start");
	assert.equal(title, "Docs & more");
	assert.match(markdown, /Getting started/);
	assert.match(markdown, /`npm i thing`/);
	assert.match(markdown, /\[guide\]\(https:\/\/site\.example\/guide#top\)/);
	assert.match(markdown, /- {1,3}First\n- {1,3}Second/);
	assert.match(markdown, /```\nconst a = 1;\n {2}const b = 2;\n```/);
	assert.match(markdown, /a chart/);
	assert.doesNotMatch(markdown, /Home|About|alert|Footer|base64/);
});

test("HTML with no article: the whole body, menus and footer left out, instead of nothing", async () => {
	const page = `<html><head><title>App</title></head><body><nav>Menu</nav><div><h2>Price list</h2><span>Tea: 2 €</span></div><footer>Foot</footer></body></html>`;
	const { title, markdown } = await fromHtml(page, "https://shop.example/");
	assert.equal(title, "App");
	assert.match(markdown, /Price list/);
	assert.match(markdown, /Tea: 2 €/);
	assert.doesNotMatch(markdown, /Menu|Foot/);
	assert.equal((await fromHtml("<html><body><script>x()</script></body></html>", "https://x.example/")).markdown, "");
});

test("addresses: a bare host gets https, the fragment goes, other schemes are refused", () => {
	assert.equal(pageUrl("example.com/a#x"), "https://example.com/a");
	assert.throws(() => pageUrl("file:///etc/passwd"), PageUnavailable);
	assert.throws(() => pageUrl("http://"), PageUnavailable);
});

test("a page is fetched once and read from the cache for 15 minutes; the final address after redirects is kept", async () => {
	let t = 0;
	const w = web({ "/a": html(ARTICLE) });
	const pages = createPageReader({ fetch: w.fetch, now: () => t });
	const first = await pages.read("https://site.example/a");
	assert.equal(first.cached, false);
	assert.equal(first.title, "Docs & more");
	assert.equal((await pages.read("https://site.example/a")).cached, true);
	assert.equal(w.calls.length, 1);
	t += 16 * 60_000;
	assert.equal((await pages.read("https://site.example/a")).cached, false);
});

test("content types: text and JSON as they are; a failed status and a binary are refused plainly", async () => {
	const w = web({
		"/x.json": { body: '{"a":1}', headers: { "content-type": "application/json" } },
		"/notes.md": { body: "# Notes\n\n\n\n\nline", headers: { "content-type": "text/markdown" } },
		"/file.pdf": { body: "%PDF", headers: { "content-type": "application/pdf" } },
		"/down": { body: "oops", status: 503 },
	});
	const pages = createPageReader({ fetch: w.fetch });
	assert.equal((await pages.read("https://s.example/x.json")).markdown, '{"a":1}');
	assert.equal((await pages.read("https://s.example/notes.md")).markdown, "# Notes\n\nline");
	await assert.rejects(pages.read("https://s.example/missing"), /HTTP 404 Not Found/);
	await assert.rejects(pages.read("https://s.example/down"), /HTTP 503/);
	await assert.rejects(pages.read("https://s.example/file.pdf"), /a PDF that could not be read/);
});

test("charsets: the Content-Type's, a <meta>'s, a BOM over both, unknown labels as UTF-8", async () => {
	const cp1251 = Uint8Array.from([0xcf, 0xf0, 0xe8, 0xe2, 0xb3, 0xf2]); // "Привіт" in windows-1251
	const w = web({
		"/header": { body: cp1251, headers: { "content-type": "text/plain; charset=windows-1251" } },
		"/meta": {
			body: Buffer.concat([
				Buffer.from('<html><head><meta charset="windows-1251"><title>T</title></head><body><p>'),
				Buffer.from(cp1251),
				Buffer.from("</p></body></html>"),
			]),
			headers: { "content-type": "text/html" },
		},
		"/bom": {
			body: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("Привіт")]),
			headers: { "content-type": "text/plain; charset=windows-1251" },
		},
		"/unknown": { body: Buffer.from("Привіт"), headers: { "content-type": "text/plain; charset=nonsense-9" } },
	});
	const pages = createPageReader({ fetch: w.fetch });
	for (const path of ["/header", "/meta", "/bom", "/unknown"])
		assert.match((await pages.read(`https://c.example${path}`)).markdown, /Привіт/, path);
});

test("Markdown is asked for first; short Markdown is asked again as a browser asks, and the longer one is kept", async () => {
	const long = `# Guide\n\n${"Real docs text. ".repeat(60)}`;
	const w = web({
		"/docs": (accept) =>
			accept.startsWith("text/markdown")
				? { body: long, headers: { "content-type": "text/markdown; charset=utf-8" } }
				: html(ARTICLE),
		"/stub": (accept) =>
			accept.startsWith("text/markdown")
				? { body: "# Stub", headers: { "content-type": "text/markdown" } }
				: html(ARTICLE),
	});
	const pages = createPageReader({ fetch: w.fetch });
	const docs = await pages.read("https://d.example/docs");
	assert.equal(docs.title, "Guide");
	assert.equal(w.calls.length, 1, "full Markdown: one request");
	const stub = await pages.read("https://d.example/stub");
	assert.match(stub.markdown, /Getting started/, "the HTML had more");
	assert.equal(w.calls.length, 3);
	assert.match(w.accepts[2]!, /^text\/html/);
});

test("Cloudflare's bot check is refused plainly, not read as the page", async () => {
	const challenge = `<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={}</script><script src="/cdn-cgi/challenge-platform/x.js"></script></body></html>`;
	const w = web({
		"/cf": html(challenge),
		"/hdr": {
			...html("<html><body>x</body></html>"),
			headers: { "content-type": "text/html", "cf-mitigated": "challenge" },
		},
	});
	const pages = createPageReader({ fetch: w.fetch });
	await assert.rejects(pages.read("https://cf.example/cf"), /Cloudflare's bot check/);
	await assert.rejects(pages.read("https://cf.example/hdr"), /Cloudflare's bot check/);
});

test("a page built by scripts says so beside what little it had", async () => {
	const app = `<html><head><title>App</title></head><body><div id="root">Loading…</div><script src="/app.js"></script></body></html>`;
	const w = web({ "/app": html(app) });
	const page = await createPageReader({ fetch: w.fetch }).read("https://a.example/app");
	assert.match(page.note ?? "", /builds its text with JavaScript/);
	assert.match(partText(pagePart(page, 0, CHARS_MAX)), /\[The page builds its text with JavaScript/);
});

test("a body over 5 MB is refused, not read in part", async () => {
	const w = web({ "/big": { body: "x".repeat(5 * 1024 * 1024 + 10), headers: { "content-type": "text/plain" } } });
	await assert.rejects(createPageReader({ fetch: w.fetch }).read("https://b.example/big"), /larger than 5 MB/);
});

const pageOf = (markdown: string): Page => ({ url: "https://p.example/", title: "P", markdown });

test("paging: cut with the offset to read on from, and reading on leaves no gap", () => {
	const text = "abcdefghij".repeat(10_000);
	const first = pagePart(pageOf(text), 0, 30_000);
	assert.equal(first.text.length, 30_000);
	assert.equal(first.nextOffset, 30_000);
	assert.match(partText(first), /\[Truncated: characters 0–30000 of 100000\. Call web_fetch again with offset: 30000/);
	let joined = first.text;
	let next: number | undefined = first.nextOffset;
	while (next !== undefined) {
		const part = pagePart(pageOf(text), next, CHARS_MAX);
		joined += part.text;
		next = part.nextOffset;
	}
	assert.equal(joined, text);
	assert.throws(() => pagePart(pageOf(text), 100_000, CHARS_MAX), /past its end/);
	assert.match(partText(pagePart(pageOf(""), 0, CHARS_MAX)), /no readable text/);
});

test("paging stays under the output limits for multibyte text and many short lines, and never splits a pair", () => {
	const wide = pagePart(pageOf("я".repeat(60_000)), 0, CHARS_MAX);
	assert.ok(Buffer.byteLength(partText(wide)) <= OUTPUT_LIMITS.maxBytes, "bytes");
	const lines = pagePart(pageOf("a\n".repeat(30_000)), 0, CHARS_MAX);
	assert.ok(partText(lines).split("\n").length <= OUTPUT_LIMITS.maxLines, "lines");
	const emoji = "😀".repeat(30_000);
	const part = pagePart(pageOf(emoji), 1, 1001);
	assert.equal(part.offset, 0, "an offset inside a pair steps back off it");
	assert.equal(part.text.length % 2, 0);
	assert.ok(part.nextOffset! % 2 === 0);
});
