// The page reader on a mocked web: the article as Markdown (and the whole body when there is none), charsets, paging
// within the output limits, refusals, and the cache that reading on uses. Cases after pi-durable-agent's
// `extensions/web-fetch/server.test.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	CHARS_MAX,
	createPageReader,
	fromHtml,
	OUTPUT_LIMITS,
	type Page,
	PageUnavailable,
	pagePart,
	pageUrl,
	partText,
} from "../page.ts";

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
function web(pages: Record<string, { body: BodyInit; headers?: Record<string, string>; status?: number }>) {
	const calls: string[] = [];
	const fetch = (async (url: string | URL | Request) => {
		calls.push(String(url));
		const found = pages[new URL(String(url)).pathname];
		if (found === undefined) return new Response("no", { status: 404, statusText: "Not Found" });
		return new Response(found.body, { status: found.status ?? 200, headers: found.headers ?? {} });
	}) as typeof globalThis.fetch;
	return { fetch, calls };
}
const html = (body: BodyInit) => ({ body, headers: { "content-type": "text/html; charset=utf-8" } });

test("HTML: the article as Markdown, links absolute, code fenced, inline images as their alt, chrome left out", () => {
	const { title, markdown } = fromHtml(ARTICLE, "https://site.example/docs/start");
	assert.equal(title, "Docs & more");
	assert.match(markdown, /Getting started/);
	assert.match(markdown, /`npm i thing`/);
	assert.match(markdown, /\[guide\]\(https:\/\/site\.example\/guide#top\)/);
	assert.match(markdown, /- {1,3}First\n- {1,3}Second/);
	assert.match(markdown, /```\nconst a = 1;\n {2}const b = 2;\n```/);
	assert.match(markdown, /a chart/);
	assert.doesNotMatch(markdown, /Home|About|alert|Footer|base64/);
});

test("HTML with no article: the whole body, menus and footer left out, instead of nothing", () => {
	const page = `<html><head><title>App</title></head><body><nav>Menu</nav><div><h2>Price list</h2><span>Tea: 2 €</span></div><footer>Foot</footer></body></html>`;
	const { title, markdown } = fromHtml(page, "https://shop.example/");
	assert.equal(title, "App");
	assert.match(markdown, /Price list/);
	assert.match(markdown, /Tea: 2 €/);
	assert.doesNotMatch(markdown, /Menu|Foot/);
	assert.deepEqual(fromHtml("<html><body><script>x()</script></body></html>", "https://x.example/").markdown, "");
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
	await assert.rejects(pages.read("https://s.example/file.pdf"), /no text page \(application\/pdf\)/);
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
