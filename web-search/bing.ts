// Bing's plain result page, the second source: asked when DuckDuckGo refuses or can't be reached. Pure parsing; the
// requests are `search.ts`'s. After Strata's `web-search-bing.mjs` (MIT, github.com/Niko1221/Strata).

import { decode, plain } from "./html.ts";
import type { SearchResult } from "./results.ts";

export const BING_URL = "https://www.bing.com/search";

/** Bing wraps every result link in its own redirect (`/ck/a?...&u=a1<base64url of the real address>`). */
export function bingTarget(href: string): string | undefined {
	try {
		const url = new URL(decode(href).trim(), "https://www.bing.com/");
		if (/(^|\.)bing\.com$/i.test(url.hostname)) {
			const u = url.searchParams.get("u");
			if (u === null || !u.startsWith("a1")) return undefined; // Bing's own page (images, maps, "more results")
			const real = new URL(Buffer.from(u.slice(2), "base64url").toString("utf8"));
			return /^https?:$/.test(real.protocol) ? real.href : undefined;
		}
		return /^https?:$/.test(url.protocol) ? url.href : undefined;
	} catch {
		return undefined;
	}
}

/** The result list of the page. Tolerant: a result needs a link and a title; the snippet is optional. */
export function parseBing(html: string): SearchResult[] {
	const out: SearchResult[] = [];
	const seen = new Set<string>();
	for (const block of html.split(/<li\b[^>]*\bclass="[^"]*\bb_algo\b[^"]*"/i).slice(1)) {
		const end = block.search(/<li\b[^>]*\bclass="[^"]*\bb_(?:algo|ans|ad|pag)\b/i);
		const body = end > 0 ? block.slice(0, end) : block;
		const h2 = /<h2\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(body);
		if (h2 === null) continue;
		const href = /\bhref="([^"]*)"/i.exec(h2[1]!)?.[1];
		const url = href === undefined ? undefined : bingTarget(href);
		const title = plain(h2[2]!);
		if (url === undefined || title === "" || seen.has(url)) continue;
		const snippetHtml =
			/<p\b[^>]*class="[^"]*\bb_lineclamp\d*\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1] ??
			/<div\b[^>]*class="[^"]*\bb_caption\b[^"]*"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1];
		const snippet = snippetHtml === undefined ? "" : plain(snippetHtml);
		seen.add(url);
		out.push(snippet === "" ? { url, title } : { url, title, snippet });
	}
	return out;
}

/** Bing serves a challenge page or a refusal instead of results. A page with results is never blocked. */
export function bingLooksBlocked(status: number, html: string): boolean {
	if (status === 403 || status === 429 || status === 503) return true;
	const text = html.slice(0, 80_000);
	if (/\bclass="[^"]*\bb_algo\b/.test(text)) return false;
	return /captcha|unusual traffic|are you a robot|verify you are (?:a )?human|\bcf-chl|challenge-platform/i.test(text);
}
