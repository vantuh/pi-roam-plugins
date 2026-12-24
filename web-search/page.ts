// Reading one web page for the agent (`web_fetch`): a GET as a browser makes it, the page's main content as Markdown,
// kept in a short cache so reading on (`offset`) asks the site only once, and paged to fit the tool's output limits.
// No Pi Roam imports: tested alone (`test/page.test.ts`).
//
// The HTML path (linkedom, then Readability, then Turndown), the charset rules and the paging follow pi-durable-agent's
// `extensions/web-fetch/server/page.ts`, itself ported from Nico Bailon's pi-web-access `extract.ts` (MIT, © 2025 Nico
// Bailon). A page Readability finds no article in (often one built by scripts) falls back to its whole body, menus
// and page chrome left out, instead of nothing.
//
// No guard against private addresses, on purpose: the agents already have bash and curl on this machine.

import { Readability } from "@mozilla/readability";
// The self-contained build: the package entry requires the optional `canvas` addon, which Pi's bundler cannot resolve.
import { parseHTML } from "linkedom/worker";
import TurndownService from "turndown";
import { USER_AGENT } from "./search.ts";

/** What the harness keeps of one tool result; the tool declares it and `pagePart` pages to fit it. */
export const OUTPUT_LIMITS = { maxBytes: 50 * 1024, maxLines: 2000 } as const;
/** The most characters one part has. */
export const CHARS_MAX = 40_000;

// Room left under the limits for what `pagePart` doesn't count exactly.
const BYTES_MARGIN = 512;
const LINES_MARGIN = 10;
const TIMEOUT_MS = 30_000;
/** The most bytes read of a page: past it the page is refused, never read in part. */
const BODY_MAX = 5 * 1024 * 1024;
const CACHE_MS = 15 * 60_000;
const CACHE_SIZE = 40;
const ACCEPT = "text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.8";

/** Why a page could not be read: the message the model reads. */
export class PageUnavailable extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "PageUnavailable";
	}
}

/** A page read whole: its final address (after redirects), its title (`""`: none) and its text as Markdown. */
export type Page = { readonly url: string; readonly title: string; readonly markdown: string };

export type PageDeps = { readonly fetch?: typeof globalThis.fetch; readonly now?: () => number };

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
		throw new PageUnavailable(`${asked.slice(0, 200)} is no web address.`);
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
	try {
		const res = await fetchImpl(url, {
			redirect: "follow",
			headers: { "user-agent": USER_AGENT, accept: ACCEPT, "accept-language": "en-US,en;q=0.9" },
			signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
		});
		const finalUrl = res.url || url;
		if (!res.ok) {
			await discard(res);
			throw new PageUnavailable(
				`${finalUrl} answered HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}.`,
			);
		}
		const contentType = res.headers.get("content-type") ?? "";
		const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
		const isHtml = type === "text/html" || type === "application/xhtml+xml";
		// A page served without a content type is read as text rather than refused.
		const isText = type === "" || isHtml || type.startsWith("text/") || /json|xml|yaml|javascript/.test(type);
		if (!isText) {
			await discard(res);
			throw new PageUnavailable(
				`${finalUrl} is no text page (${type}). PDFs, images and other files: download them with a shell command.`,
			);
		}
		const body = res.body === null ? new Uint8Array() : await readBody(res.body);
		if (body === undefined) throw new PageUnavailable(`${finalUrl} is larger than 5 MB: not read.`);
		const text = decode(body, contentType, isHtml);
		const sniffedHtml = isHtml || (type === "" && /^\s*(?:<!doctype html|<html)/i.test(text));
		const converted = sniffedHtml ? fromHtml(text, finalUrl) : { title: "", markdown: text };
		return { url: finalUrl, title: converted.title, markdown: collapse(converted.markdown) };
	} catch (error) {
		if (error instanceof PageUnavailable) throw error;
		if (signal?.aborted) throw new PageUnavailable("Opening the page was cancelled.", { cause: error });
		if (timeout.aborted)
			throw new PageUnavailable(`${url} did not answer within ${TIMEOUT_MS / 1000} seconds.`, { cause: error });
		throw new PageUnavailable(`${url} could not be reached (${reason(error)}).`, { cause: error });
	}
}

function reason(error: unknown): string {
	const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
	return cause instanceof Error ? cause.message : String(cause);
}

/** A part of a page: its text from `offset`, and where the next part starts when there is more. */
export type PagePart = {
	readonly url: string;
	readonly title?: string;
	readonly text: string;
	readonly offset: number;
	readonly total: number;
	readonly nextOffset?: number;
};

/**
 * The page's Markdown from `offset`, at most `maxChars` characters and never past the tool's output limits (which
 * cut a result without saying where), never inside a surrogate pair, at least one character. An offset past the end
 * is an error.
 */
export function pagePart(page: Page, offset: number, maxChars: number): PagePart {
	const total = page.markdown.length;
	const head = { url: page.url, ...(page.title === "" ? {} : { title: page.title }) };
	if (offset >= total) {
		if (offset === 0) return { ...head, text: "", offset: 0, total };
		throw new PageUnavailable(`The page has ${total} characters, so offset ${offset} is past its end.`);
	}
	const start = isLowSurrogate(page.markdown.charCodeAt(offset)) ? offset - 1 : offset;
	const end = partEnd(page, start, Math.min(maxChars, CHARS_MAX));
	return {
		...head,
		text: page.markdown.slice(start, end),
		offset: start,
		total,
		...(end < total ? { nextOffset: end } : {}),
	};
}

/** The text the model reads for `part`: the title and address, the part, and how to read on. */
export function partText(part: PagePart): string {
	const head = `${part.title === undefined ? "" : `# ${part.title}\n`}URL: ${part.url}`;
	if (part.total === 0) return `${head}\n\n(The page has no readable text; it may need JavaScript or a login.)`;
	return `${head}\n\n${part.text}${partNote(part.offset, part.nextOffset, part.total)}`;
}

function partNote(start: number, next: number | undefined, total: number): string {
	if (next !== undefined)
		return `\n\n[Truncated: characters ${start}–${next} of ${total}. Call web_fetch again with offset: ${next} for more.]`;
	return start > 0 ? `\n\n[Characters ${start}–${total} of ${total}: the end of the page.]` : "";
}

function partEnd(page: Page, start: number, maxChars: number): number {
	const { markdown } = page;
	const total = markdown.length;
	const fixed = `# ${page.title}\nURL: ${page.url}\n\n${partNote(total, total, total)}`;
	const maxBytes = OUTPUT_LIMITS.maxBytes - BYTES_MARGIN - Buffer.byteLength(fixed);
	// N newlines make N + 1 lines.
	const maxNewlines = OUTPUT_LIMITS.maxLines - 1 - LINES_MARGIN - (fixed.split("\n").length - 1);
	const limit = Math.min(start + maxChars, total);
	let bytes = 0;
	let newlines = 0;
	let end = start;
	while (end < limit) {
		const point = markdown.codePointAt(end) ?? 0;
		const size = point > 0xffff ? 2 : 1;
		const width = point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
		const newline = point === 10 ? 1 : 0;
		if (end > start && (bytes + width > maxBytes || newlines + newline > maxNewlines)) break;
		if (end + size > limit && end > start) break;
		bytes += width;
		newlines += newline;
		end += size;
	}
	return end;
}

const isLowSurrogate = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/**
 * The body decoded with the charset the response names: a BOM first, then its Content-Type, then an HTML `<meta>`,
 * then UTF-8. A label TextDecoder doesn't know falls back to UTF-8 too.
 */
function decode(body: Uint8Array, contentType: string, isHtml: boolean): string {
	const label = bomOf(body) ?? labelOf(contentType) ?? metaLabelOf(body, isHtml);
	if (label === undefined) return new TextDecoder().decode(body);
	try {
		return new TextDecoder(label).decode(body);
	} catch {
		return new TextDecoder().decode(body);
	}
}

/** A BOM outranks every declaration, as in a browser; TextDecoder strips it. */
function bomOf(body: Uint8Array): string | undefined {
	const [first, second, third] = body;
	if (first === 0xef && second === 0xbb && third === 0xbf) return "utf-8";
	if (first === 0xff && second === 0xfe) return "utf-16le";
	if (first === 0xfe && second === 0xff) return "utf-16be";
	return undefined;
}

const labelOf = (source: string): string | undefined => /charset\s*=\s*["']?([^"';,\s/>]+)/i.exec(source)?.[1];

/**
 * A `<meta>` label, with utf-16 and utf-32 read as UTF-8: an ASCII page can't really be either, and decoding it as
 * one loses the whole document. Only a `<meta>` tag counts: prose may name a charset.
 */
function metaLabelOf(body: Uint8Array, isHtml: boolean): string | undefined {
	if (!isHtml) return undefined;
	const head = new TextDecoder("latin1").decode(body.subarray(0, 4096));
	const label = /<meta[^>]+charset\s*=\s*["']?([^"'\s/>;]+)/i.exec(head)?.[1];
	if (label === undefined) return undefined;
	return /utf-?16|utf-?32/i.test(label) ? "utf-8" : label;
}

/** Releases a response not read, so its socket goes back to the pool. */
async function discard(res: Response): Promise<void> {
	await res.body?.cancel().catch(() => {});
}

/** The body, or undefined once it passes the cap: reading stops there instead of buffering the rest. */
async function readBody(body: ReadableStream<Uint8Array>): Promise<Uint8Array | undefined> {
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return Buffer.concat(chunks, size);
		size += value.length;
		if (size > BODY_MAX) {
			await reader.cancel().catch(() => {});
			return undefined;
		}
		chunks.push(value);
	}
}

const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
// `svg` is no HTML element to the DOM typings, but Turndown matches it by name.
turndown.remove([
	"script",
	"style",
	"noscript",
	"iframe",
	"template",
	"svg",
	"canvas",
	"object",
	"form",
	"button",
] as TurndownService.Filter);

// A link with no text (a vote arrow, an icon) and an image with no alt (a spacer) say nothing to the agent.
turndown.addRule("empty-link", {
	filter: (node) =>
		node.nodeName === "A" &&
		(node.textContent ?? "").trim() === "" &&
		node.querySelector("img[alt]:not([alt=''])") === null,
	replacement: () => "",
});
turndown.addRule("image-without-alt", {
	filter: (node) => node.nodeName === "IMG" && (node.getAttribute("alt") ?? "").trim() === "",
	replacement: () => "",
});

/** The site around the page, left out before Readability reads it: it keeps them on a short page. */
const AROUND = "nav, aside, footer, dialog, [role=navigation], [role=contentinfo], [role=dialog], [aria-hidden=true]";
/** What the whole-body fallback leaves out besides: a page's own header and what never is text. */
const CHROME = `${AROUND}, script, style, noscript, iframe, template, svg, header, form, button`;

/**
 * The page's title and main content as Markdown: Readability's article; the page's own `<main>` (or `<article>`)
 * when Readability left out its start or most of it (it keeps one of a page's many `<section>`s, as on MDN); the
 * whole body, chrome left out, when there is neither.
 */
export function fromHtml(html: string, base: string): { title: string; markdown: string } {
	const { document } = parseHTML(html);
	absolutize(document, base);
	unwrapDataImages(document);
	for (const element of document.querySelectorAll(AROUND)) element.remove();
	const documentTitle = collapseSpaces(document.title ?? "");
	// Readability changes the document it reads: it reads its own copy.
	const article = new Readability(parseHTML(document.toString()).document).parse();
	const title = collapseSpaces(article?.title ?? "") || documentTitle;
	const kept = collapseSpaces(article?.textContent ?? "");
	for (const element of document.querySelectorAll(CHROME)) element.remove();
	const main = largestOf(document, "main, [role=main], article");
	if (kept !== "" && (main === undefined || keepsMain(kept, main)))
		return { title, markdown: turndown.turndown(article!.content ?? "") };
	const body = main?.innerHTML ?? document.body?.innerHTML ?? "";
	return { title, markdown: body.trim() === "" ? "" : turndown.turndown(body) };
}

/** Readability's article is taken while it keeps at least this share of the page's `<main>` text. */
const MAIN_SHARE = 0.6;
/** A paragraph this long is the start of a page's text (shorter ones are notes, captions, bylines). */
const OPENING_MIN = 80;

/** Whether Readability's text `kept` holds `main`'s first real paragraph and most of its text. */
function keepsMain(kept: string, main: Element): boolean {
	if (kept.length < collapseSpaces(main.textContent ?? "").length * MAIN_SHARE) return false;
	for (const paragraph of main.querySelectorAll("p")) {
		const text = collapseSpaces(paragraph.textContent ?? "");
		if (text.length >= OPENING_MIN) return kept.includes(text.slice(0, OPENING_MIN));
	}
	return true;
}

/** The element matching `selector` with the most text, or none. */
function largestOf(document: Document, selector: string): Element | undefined {
	let best: Element | undefined;
	let most = 0;
	for (const element of document.querySelectorAll(selector)) {
		const size = collapseSpaces(element.textContent ?? "").length;
		if (size > most) {
			best = element;
			most = size;
		}
	}
	return best;
}

/** An inline image is a page of base64 in Markdown; its alt text is the part worth keeping. */
function unwrapDataImages(document: Document): void {
	for (const image of document.querySelectorAll("img[src]")) {
		if (!(image.getAttribute("src") ?? "").toLowerCase().startsWith("data:")) continue;
		image.replaceWith(document.createTextNode(image.getAttribute("alt") ?? ""));
	}
}

/** Readability resolves only what it keeps, so links are made absolute before it reads the page. */
function absolutize(document: Document, base: string): void {
	for (const element of document.querySelectorAll("a[href], img[src]")) {
		for (const attribute of ["href", "src"]) {
			const value = element.getAttribute(attribute);
			if (value === null) continue;
			try {
				element.setAttribute(attribute, new URL(value, base).href);
			} catch {
				// A malformed link stays as the page wrote it.
			}
		}
	}
}

const collapse = (markdown: string): string => markdown.replace(/\n{3,}/g, "\n\n").trim();

const collapseSpaces = (text: string): string => text.replace(/\s+/g, " ").trim();
