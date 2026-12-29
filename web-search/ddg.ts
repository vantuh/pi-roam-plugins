// DuckDuckGo's plain result page (`html.duckduckgo.com/html/`), read as a browser reads it. Pure parsing: the request,
// its pacing and the cooldowns are `search.ts`'s. After Strata's `web-search-ddg.mjs` (MIT, github.com/Niko1221/Strata)
// and pi-web-access's `duckduckgo.ts` (MIT, Nico Bailon). Its lite page is not asked: it draws on the same budget.

import { decode, dedupe, plain } from "./html.ts";
import type { SearchResult } from "./results.ts";

export const DDG_HTML_URL = "https://html.duckduckgo.com/html/";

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

/** The page says it found nothing: an answer, unlike a page with no results it can be read from (a changed page). */
export function ddgSaysNoResults(html: string): boolean {
	return /class="[^"]*\bno-results/i.test(html);
}

/** DuckDuckGo asks a program to prove it is a person by a refusal status or a challenge page instead of results. */
export function ddgLooksBlocked(status: number, html: string): boolean {
	if (status === 202 || status === 403 || status === 418 || status === 429) return true;
	if (/class="[^"]*\bresult__a\b/.test(html)) return false;
	const top = html.slice(0, 60_000);
	if (/anomaly-modal|anomaly\.js|challenge-form/i.test(top)) return true;
	// The page that found nothing repeats the query, so there these words may be the agent's own.
	return !ddgSaysNoResults(html) && /unusual traffic|are you a (?:robot|human)|captcha/i.test(top);
}

function withSnippet(row: { url: string; title: string }, html: string | undefined): SearchResult {
	const snippet = html === undefined ? "" : plain(html);
	return snippet === "" ? row : { ...row, snippet };
}
