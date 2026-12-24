// DuckDuckGo's plain result pages, read as a browser reads them: the HTML page (`html.duckduckgo.com/html/`) and the
// lite page (a table, `lite.duckduckgo.com/lite/`), asked only when the HTML page gives nothing. Pure parsing: the
// requests, their pacing and the cooldowns are `search.ts`'s. After Strata's `web-search-ddg.mjs` (MIT,
// github.com/Niko1221/Strata).

import { decode, dedupe, plain } from "./html.ts";
import type { SearchResult } from "./results.ts";

export const DDG_HTML_URL = "https://html.duckduckgo.com/html/";
export const DDG_LITE_URL = "https://lite.duckduckgo.com/lite/";

/** DuckDuckGo wraps every result link in its own redirect; the real address is its `uddg`. */
export function ddgTarget(href: string): string | undefined {
	let value = decode(href).trim();
	if (value.startsWith("//")) value = `https:${value}`;
	try {
		const url = new URL(value, "https://duckduckgo.com/");
		const target = url.searchParams.get("uddg");
		if (target) return new URL(target).href;
		// An internal link, an ad or a "more results" link.
		if (url.hostname.endsWith("duckduckgo.com")) return undefined;
		return /^https?:$/.test(url.protocol) ? url.href : undefined;
	} catch {
		return undefined;
	}
}

/** The result list of the HTML page. Tolerant: a result needs a link and a title; the snippet is optional. */
export function parseDdgHtml(html: string): SearchResult[] {
	const out: SearchResult[] = [];
	const links = [...html.matchAll(/<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>/gi)];
	for (let i = 0; i < links.length; i++) {
		const open = links[i]!;
		const start = open.index + open[0].length;
		const chunk = html.slice(start, links[i + 1]?.index ?? html.length);
		const close = chunk.indexOf("</a>");
		if (close < 0) continue;
		const href = /href="([^"]*)"/i.exec(open[0])?.[1];
		const url = href === undefined ? undefined : ddgTarget(href);
		const title = plain(chunk.slice(0, close));
		if (url === undefined || title === "") continue;
		// An ad is a result block whose own opening tag says so (the block holding this link, not the one before it).
		const block = html.lastIndexOf('<div class="result', open.index);
		if (block >= 0 && /result--ad|result__ad/.test(html.slice(block, html.indexOf(">", block) + 1))) continue;
		const snippet = /<(?:a|td|div)\b[^>]*class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/i.exec(
			chunk,
		)?.[1];
		out.push(withSnippet({ url, title }, snippet));
	}
	return dedupe(out);
}

/** The result list of the lite page (a table), read when the HTML page gives nothing. */
export function parseDdgLite(html: string): SearchResult[] {
	const out: SearchResult[] = [];
	const links = [...html.matchAll(/<a\b[^>]*class=['"][^'"]*\bresult-link\b[^'"]*['"][^>]*>/gi)];
	for (let i = 0; i < links.length; i++) {
		const open = links[i]!;
		const start = open.index + open[0].length;
		const chunk = html.slice(start, links[i + 1]?.index ?? html.length);
		const close = chunk.indexOf("</a>");
		if (close < 0) continue;
		const href = /href=['"]([^'"]*)['"]/i.exec(open[0])?.[1];
		const url = href === undefined ? undefined : ddgTarget(href);
		const title = plain(chunk.slice(0, close));
		if (url === undefined || title === "") continue;
		const snippet = /<td\b[^>]*class=['"][^'"]*\bresult-snippet\b[^'"]*['"][^>]*>([\s\S]*?)<\/td>/i.exec(chunk)?.[1];
		out.push(withSnippet({ url, title }, snippet));
	}
	return dedupe(out);
}

/** DuckDuckGo asks a program to prove it is a person by a refusal status or a challenge page instead of results. */
export function ddgLooksBlocked(status: number, html: string): boolean {
	if (status === 202 || status === 403 || status === 418 || status === 429) return true;
	return (
		/anomaly-modal|anomaly\.js|unusual traffic|are you a (?:robot|human)|captcha|challenge-form/i.test(
			html.slice(0, 60_000),
		) && !/class="[^"]*\bresult__a\b/.test(html)
	);
}

function withSnippet(row: { url: string; title: string }, html: string | undefined): SearchResult {
	const snippet = html === undefined ? "" : plain(html);
	return snippet === "" ? row : { ...row, snippet };
}
