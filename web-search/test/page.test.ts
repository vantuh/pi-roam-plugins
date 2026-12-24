// The page reader on a mocked web: HTML to Markdown, text as it is, refusals, and the cache that reading on uses.

import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageReader, htmlToText, PageUnavailable, pageUrl } from "../page.ts";

const ARTICLE = `<!doctype html><html><head><title>Docs &amp; more</title><style>.x{}</style></head><body>
<nav><a href="/">Home</a> <a href="/about">About</a></nav>
<main>
<h1>Getting started</h1>
<p>Install it with <code>npm i thing</code> and read the <a href="/guide#top">guide</a>.
This paragraph is long enough to count as the page's main text, so the reader picks the main element over the rest.</p>
<ul><li>First</li><li>Second <a href="javascript:void(0)">nothing</a></li></ul>
<pre><code>const a = 1;
  const b = 2;</code></pre>
<script>alert("no")</script>
</main>
<footer>© 2026</footer></body></html>`;

test("HTML: the main element as Markdown, links absolute, code blocks keep their lines, chrome left out", () => {
	const { title, text } = htmlToText(ARTICLE, "https://site.example/docs/start");
	assert.equal(title, "Docs & more");
	assert.match(text, /^# Getting started/);
	assert.match(text, /`npm i thing`/);
	assert.match(text, /\[guide\]\(https:\/\/site\.example\/guide#top\)/);
	assert.match(text, /- First\n- Second nothing/);
	assert.match(text, /```\nconst a = 1;\n {2}const b = 2;\n```/);
	assert.doesNotMatch(text, /Home|About|alert|© 2026/);
});

test("addresses: a bare host gets https, other schemes are refused", () => {
	assert.equal(pageUrl("example.com/a#x"), "https://example.com/a");
	assert.throws(() => pageUrl("file:///etc/passwd"), PageUnavailable);
	assert.throws(() => pageUrl("http://"), PageUnavailable);
});

test("a page is fetched once and read from the cache after; errors and binaries are refused plainly", async () => {
	let t = 0;
	const calls: string[] = [];
	const fetch = (async (url: string | URL | Request) => {
		calls.push(String(url));
		const at = String(url);
		if (at.endsWith("/missing")) return new Response("no", { status: 404, statusText: "Not Found" });
		if (at.endsWith(".pdf")) return new Response("%PDF", { headers: { "content-type": "application/pdf" } });
		if (at.endsWith(".json")) return new Response('{"a":1}', { headers: { "content-type": "application/json" } });
		return new Response(ARTICLE, { headers: { "content-type": "text/html; charset=utf-8" } });
	}) as typeof globalThis.fetch;
	const pages = createPageReader({ fetch, now: () => t });
	const first = await pages.read("https://site.example/a");
	assert.equal(first.cached, false);
	assert.equal((await pages.read("https://site.example/a")).cached, true);
	assert.equal(calls.length, 1);
	t += 16 * 60_000;
	assert.equal((await pages.read("https://site.example/a")).cached, false);
	assert.equal((await pages.read("https://site.example/x.json")).text, '{"a":1}');
	await assert.rejects(pages.read("https://site.example/missing"), /HTTP 404 Not Found/);
	await assert.rejects(pages.read("https://site.example/file.pdf"), /no text page \(application\/pdf\)/);
});
