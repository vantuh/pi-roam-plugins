// Reading one web page for the agent (`web_fetch`): a GET as a browser makes it, the page's text as light Markdown
// (headings, lists, links, code blocks), kept in a short cache so reading on (`offset`) asks the site only once.
// No Pi Roam imports: tested alone (`test/page.test.ts`).

import { decode, plain } from "./html.ts";
import { USER_AGENT } from "./search.ts";

const TIMEOUT_MS = 20_000;
/** The most bytes read of a page: past it the rest is left out (and said so). */
const BODY_MAX = 5 * 1024 * 1024;
const CACHE_MS = 15 * 60_000;
const CACHE_SIZE = 40;

/** Why a page could not be read: the message the model reads. */
export class PageUnavailable extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "PageUnavailable";
	}
}

/** A page read whole: its final address (after redirects), its title, its text and what it was. */
export type Page = {
	readonly url: string;
	readonly title?: string;
	readonly contentType: string;
	readonly text: string;
	/** The body was longer than `BODY_MAX`: its end is missing. */
	readonly cut: boolean;
};

export type PageDeps = {
	readonly fetch?: typeof globalThis.fetch;
	readonly now?: () => number;
};

export type PageReader = { read(url: string, signal?: AbortSignal): Promise<Page & { readonly cached: boolean }> };

export function createPageReader({ fetch: fetchImpl = globalThis.fetch, now = Date.now }: PageDeps = {}): PageReader {
	const cache = new Map<string, { at: number; page: Page }>();
	return {
		async read(asked, signal) {
			const url = pageUrl(asked);
			const hit = cache.get(url);
			if (hit !== undefined && now() - hit.at < CACHE_MS) return { ...hit.page, cached: true };
			const page = await fetchPage(fetchImpl, url, signal);
			cache.set(url, { at: now(), page });
			if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
			return { ...page, cached: false };
		},
	};
}

/** `asked` as an http(s) address; a bare host gets https. */
export function pageUrl(asked: string): string {
	const trimmed = asked.trim();
	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
	let url: URL;
	try {
		url = new URL(withScheme);
	} catch {
		throw new PageUnavailable(`${asked} is no web address.`);
	}
	if (url.protocol !== "http:" && url.protocol !== "https:")
		throw new PageUnavailable(`web_fetch opens http and https pages only, not ${url.protocol} addresses.`);
	url.hash = "";
	return url.href;
}

async function fetchPage(
	fetchImpl: typeof globalThis.fetch,
	url: string,
	signal: AbortSignal | undefined,
): Promise<Page> {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	let res: Response;
	try {
		res = await fetchImpl(url, {
			redirect: "follow",
			headers: {
				"user-agent": USER_AGENT,
				accept: "text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.8",
				"accept-language": "en-US,en;q=0.9",
			},
			signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
		});
	} catch (error) {
		if (signal?.aborted) throw new PageUnavailable("Opening the page was cancelled.", { cause: error });
		if (timeout.aborted) throw new PageUnavailable(`${url} did not answer within 20 seconds.`, { cause: error });
		throw new PageUnavailable(`${url} could not be reached (${reason(error)}).`, { cause: error });
	}
	const finalUrl = res.url || url;
	const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
	if (!res.ok) {
		await res.body?.cancel().catch(() => {});
		throw new PageUnavailable(
			`${finalUrl} answered HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}.`,
		);
	}
	const kind = kindOf(contentType, finalUrl);
	if (kind === "binary") {
		await res.body?.cancel().catch(() => {});
		throw new PageUnavailable(
			`${finalUrl} is no text page (${contentType || "unknown type"}). Download it with a shell command instead.`,
		);
	}
	const { bytes, cut } = await readBounded(res, signal);
	const raw = new TextDecoder(charsetOf(contentType), { fatal: false }).decode(bytes);
	if (kind === "html" || (kind === "unknown" && /^\s*(?:<!doctype html|<html)/i.test(raw))) {
		const { title, text } = htmlToText(raw, finalUrl);
		return { url: finalUrl, ...(title === undefined ? {} : { title }), contentType, text, cut };
	}
	return { url: finalUrl, contentType, text: raw.replace(/\r\n?/g, "\n").trim(), cut };
}

function reason(error: unknown): string {
	const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
	return cause instanceof Error ? cause.message : String(cause);
}

/** How to read a body of `contentType`. */
function kindOf(contentType: string, url: string): "html" | "text" | "binary" | "unknown" {
	if (contentType === "") return /\.(?:pdf|png|jpe?g|gif|webp|zip|gz|mp[34]|wasm)$/i.test(url) ? "binary" : "unknown";
	if (/html|xhtml/.test(contentType)) return "html";
	if (/^text\/|json|xml|javascript|ecmascript|yaml|toml|csv|markdown|x-sh/.test(contentType)) return "text";
	return "binary";
}

function charsetOf(contentType: string): string {
	const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase() ?? "utf-8";
	try {
		new TextDecoder(charset);
		return charset;
	} catch {
		return "utf-8";
	}
}

async function readBounded(
	res: Response,
	signal: AbortSignal | undefined,
): Promise<{ bytes: Uint8Array; cut: boolean }> {
	if (res.body === null) return { bytes: new Uint8Array(), cut: false };
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	let cut = false;
	try {
		for (;;) {
			if (signal?.aborted) throw new PageUnavailable("Opening the page was cancelled.");
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			size += value.byteLength;
			if (size >= BODY_MAX) {
				cut = true;
				break;
			}
		}
	} finally {
		if (cut) await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
	const bytes = new Uint8Array(Math.min(size, BODY_MAX));
	let at = 0;
	for (const chunk of chunks) {
		const room = bytes.length - at;
		if (room <= 0) break;
		bytes.set(room < chunk.byteLength ? chunk.subarray(0, room) : chunk, at);
		at += Math.min(room, chunk.byteLength);
	}
	return { bytes, cut };
}

/** Elements whose content is never the page's text. */
const DROPPED = ["script", "style", "noscript", "template", "svg", "canvas", "iframe", "object", "select", "button"];
/** Elements that are the site around the page: dropped when the page has a `<main>` or an `<article>` to read. */
const CHROME = ["nav", "header", "footer", "aside", "form"];

/** The page's title and its text as light Markdown: headings, list items, links (absolute), code blocks, paragraphs. */
export function htmlToText(html: string, base: string): { title?: string; text: string } {
	const title = plain(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "") || undefined;
	let body = html.replace(/<!--[\s\S]*?-->/g, "");
	body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(body)?.[1] ?? body.replace(/<head\b[\s\S]*?<\/head>/i, "");
	for (const tag of DROPPED) body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, "gi"), " ");
	const main = largest(body, "main") ?? largest(body, "article");
	if (main !== undefined) body = main;
	else for (const tag of CHROME) body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, "gi"), " ");

	// Code blocks keep their lines: set aside before white space is folded, put back at the end.
	const blocks: string[] = [];
	body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_whole, inner: string) => {
		const code = decode(inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")).replace(/^\n+|\s+$/g, "");
		blocks.push(code);
		return `\n\n\uE000${blocks.length - 1}\uE000\n\n`;
	});

	body = body
		.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_whole, level: string, inner: string) => {
			const text = plain(inner);
			return text === "" ? "\n\n" : `\n\n${"#".repeat(Number(level))} ${text}\n\n`;
		})
		.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_whole, attrs: string, inner: string) => {
			const text = plain(inner);
			const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
			const target = href === null ? undefined : absolute(decode(href[1] ?? href[2] ?? href[3] ?? ""), base);
			return text === "" ? " " : target === undefined ? ` ${text} ` : ` [${text}](${target}) `;
		})
		.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_whole, inner: string) => {
			const text = plain(inner);
			return text === "" ? "" : `\`${text}\``;
		})
		.replace(/<li\b[^>]*>/gi, "\n- ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<hr\b[^>]*>/gi, "\n\n---\n\n")
		.replace(
			/<\/?(?:p|div|section|article|main|blockquote|ul|ol|dl|dt|dd|table|thead|tbody|tr|figure|figcaption|details|summary|header|footer|nav|aside|form|fieldset|address)\b[^>]*>/gi,
			"\n\n",
		)
		.replace(/<\/?t[dh]\b[^>]*>/gi, " ")
		.replace(/<img\b[^>]*\balt\s*=\s*"([^"]+)"[^>]*>/gi, (_whole, alt: string) => ` [image: ${plain(alt)}] `)
		.replace(/<[^>]*>/g, "");

	const text = decode(body)
		.split("\n")
		.map((line) => line.replace(/[ \t\f\v\u00a0]+/g, " ").trim())
		.join("\n")
		.replace(/\n(?:- *\n)+/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.replace(/\uE000(\d+)\uE000/g, (_whole, at: string) => `\`\`\`\n${blocks[Number(at)]}\n\`\`\``)
		.trim();
	return title === undefined ? { text } : { title, text };
}

/** The largest `<tag>` element's inner HTML (by length), or none. Nested ones of the same tag are not balanced. */
function largest(html: string, tag: string): string | undefined {
	let best: string | undefined;
	for (const match of html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi"))) {
		const inner = match[1]!;
		if (plain(inner).length > 200 && (best === undefined || inner.length > best.length)) best = inner;
	}
	return best;
}

function absolute(href: string, base: string): string | undefined {
	if (href === "" || href.startsWith("#") || /^(?:javascript|mailto|tel|data):/i.test(href)) return undefined;
	try {
		const url = new URL(href, base);
		return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
	} catch {
		return undefined;
	}
}
