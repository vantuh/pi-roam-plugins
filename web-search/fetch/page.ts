// Reading one web page for the agent (`web_fetch`): a GET as a browser makes it, by what the site answers the page as
// Markdown (`html-to-markdown.ts`, `pdf.ts`, `github.ts`), kept in a short cache so reading on asks the site only once.
// Which part of it a call answers is `paging.ts`'s. No Pi Roam imports here or in what it imports: tested alone.
//
// After pi-durable-agent's `extensions/web-fetch/server/page.ts`, itself ported from Nico Bailon's pi-web-access
// `extract.ts` (MIT, © 2025 Nico Bailon), as are `html-to-markdown.ts`, `charset.ts` and `paging.ts`.
//
// No guard against private addresses, on purpose: the agents already have bash and curl on this machine.

import { USER_AGENT } from "../user-agent.ts";
import { discard, readBody } from "./body.ts";
import { decodeBody } from "./charset.ts";
import { createGitHubReader, GitHubBinary } from "./github.ts";
import { collapse, fromHtml, USEFUL_MIN } from "./html-to-markdown.ts";
import { looksLikePdf, PDF_BYTES_MAX, pdfText } from "./pdf.ts";

const TIMEOUT_MS = 30_000;
const CACHE_MS = 15 * 60_000;
const CACHE_SIZE = 40;
const BROWSER_ACCEPT = "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8";
/** Markdown first: many docs sites answer it to an agent that asks (Cloudflare's, Vercel's, Mintlify's). */
const MARKDOWN_ACCEPT = "text/markdown,text/html;q=0.9,application/xhtml+xml;q=0.9,text/plain;q=0.8,*/*;q=0.7";

/** Why a page could not be read: the message the model reads. */
export class PageUnavailable extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "PageUnavailable";
	}
}

/**
 * A page read whole: its final address (after redirects), its title (`""`: none), its text as Markdown, and a note
 * when that text looks incomplete.
 */
export type Page = { readonly url: string; readonly title: string; readonly markdown: string; readonly note?: string };

type PageDeps = {
	readonly fetch?: typeof globalThis.fetch;
	readonly now?: () => number;
	/** GitHub's API token (by default `GITHUB_TOKEN`, `GH_TOKEN`, then `gh auth token`). */
	readonly gitHubToken?: () => Promise<string | undefined>;
};

export type PageReader = { read(url: string, signal?: AbortSignal): Promise<Page & { readonly cached: boolean }> };

export function createPageReader({
	fetch: fetchImpl = globalThis.fetch,
	now = Date.now,
	gitHubToken,
}: PageDeps = {}): PageReader {
	const gitHub = createGitHubReader({
		fetch: fetchImpl,
		...(gitHubToken === undefined ? {} : { token: gitHubToken }),
	});
	const cache = new Map<string, { at: number; page: Page }>();
	return {
		async read(asked, signal) {
			const url = pageUrl(asked);
			const hit = cache.get(url);
			if (hit !== undefined && now() - hit.at < CACHE_MS) return { ...hit.page, cached: true };
			const page = (await fromGitHub(gitHub, url, signal)) ?? (await fetchPage(fetchImpl, url, signal));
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

/** A github.com repository, folder or file read through GitHub (see `github.ts`); none: read it as a page. */
async function fromGitHub(
	gitHub: ReturnType<typeof createGitHubReader>,
	url: string,
	signal: AbortSignal | undefined,
): Promise<Page | undefined> {
	try {
		const found = await gitHub.read(url, signal ?? new AbortController().signal);
		if (found === undefined) return undefined;
		if ("bytes" in found) return pdfPage(found.url, found.bytes);
		return { url: found.url, title: found.title, markdown: collapse(found.markdown) };
	} catch (error) {
		if (error instanceof GitHubBinary) throw new PageUnavailable(error.message);
		if (signal?.aborted) throw new PageUnavailable("Opening the page was cancelled.", { cause: error });
		return undefined;
	}
}

/** A PDF's text as a page. */
async function pdfPage(url: string, bytes: Uint8Array): Promise<Page> {
	try {
		const text = await pdfText(bytes, url);
		return { url, ...text, markdown: collapse(text.markdown) };
	} catch (error) {
		throw new PageUnavailable(`${url} is a PDF that could not be read (${reason(error)}).`, { cause: error });
	}
}

async function fetchPage(
	fetchImpl: typeof globalThis.fetch,
	url: string,
	signal: AbortSignal | undefined,
): Promise<Page> {
	const deadline = AbortSignal.timeout(TIMEOUT_MS);
	const both = signal === undefined ? deadline : AbortSignal.any([signal, deadline]);
	try {
		const first = await fetchOnce(fetchImpl, url, MARKDOWN_ACCEPT, both);
		// Short Markdown is asked again as a browser asks: the HTML may hold what the Markdown left out.
		if (first.kind !== "markdown" || first.page.markdown.length >= USEFUL_MIN) return first.page;
		const again = await fetchOnce(fetchImpl, url, BROWSER_ACCEPT, both).catch(() => undefined);
		return again !== undefined && again.page.markdown.length > first.page.markdown.length ? again.page : first.page;
	} catch (error) {
		if (error instanceof PageUnavailable) throw error;
		if (signal?.aborted) throw new PageUnavailable("Opening the page was cancelled.", { cause: error });
		if (deadline.aborted)
			throw new PageUnavailable(`${url} did not answer within ${TIMEOUT_MS / 1000} seconds.`, { cause: error });
		throw new PageUnavailable(`${url} could not be reached (${reason(error)}).`, { cause: error });
	}
}

/** One GET with `accept`: the page read, and whether the site answered Markdown. */
async function fetchOnce(
	fetchImpl: typeof globalThis.fetch,
	url: string,
	accept: string,
	signal: AbortSignal,
): Promise<{ kind: "markdown" | "other"; page: Page }> {
	const res = await fetchImpl(url, {
		redirect: "follow",
		headers: { "user-agent": USER_AGENT, accept, "accept-language": "en-US,en;q=0.9" },
		signal,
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
	// A PDF, or a download that may be one (served as bytes under a .pdf name): read for its text.
	if (
		type === "application/pdf" ||
		(/octet-stream|x-download|force-download/.test(type) && /\.pdf$/i.test(new URL(finalUrl).pathname))
	) {
		const bytes = await readBody(res, PDF_BYTES_MAX);
		if (bytes === undefined) throw new PageUnavailable(`${finalUrl} is a PDF larger than 20 MB: not read.`);
		if (!looksLikePdf(bytes)) throw new PageUnavailable(`${finalUrl} was served as a PDF but is none.`);
		return { kind: "other", page: await pdfPage(finalUrl, bytes) };
	}
	if (!isText) {
		await discard(res);
		throw new PageUnavailable(
			`${finalUrl} is no text page (${type}). Images, archives and other files: download them with a shell command.`,
		);
	}
	const body = await readBody(res);
	if (body === undefined) throw new PageUnavailable(`${finalUrl} is larger than 5 MB: not read.`);
	const text = decodeBody(body, contentType, isHtml);
	const sniffedHtml = isHtml || (type === "" && /^\s*(?:<!doctype html|<html)/i.test(text));
	if (sniffedHtml && cloudflareChallenge(res, text))
		throw new PageUnavailable(
			`${finalUrl} answered Cloudflare's bot check ("Just a moment…") instead of the page: it can't be read without a browser.`,
		);
	const kind = type === "text/markdown" || type === "text/x-markdown" ? "markdown" : "other";
	if (!sniffedHtml) {
		const title = kind === "markdown" ? markdownTitle(text) : "";
		return { kind, page: { url: finalUrl, title, markdown: collapse(text) } };
	}
	const content = await fromHtml(text, finalUrl);
	return { kind, page: { url: finalUrl, ...content, markdown: collapse(content.markdown) } };
}

/** Cloudflare's "Just a moment…" page, by its header or its own markers. */
function cloudflareChallenge(res: Response, html: string): boolean {
	if (res.headers.get("cf-mitigated") === "challenge") return true;
	return (
		/<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html) &&
		html.includes("_cf_chl_opt") &&
		html.includes("/cdn-cgi/challenge-platform/")
	);
}

/** A Markdown text's first `# ` heading, as its title; `""` for none (other text has no title). */
function markdownTitle(text: string): string {
	return /^#\s+(.+)$/m.exec(text.slice(0, 4000))?.[1]?.trim() ?? "";
}

function reason(error: unknown): string {
	const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
	return cause instanceof Error ? cause.message : String(cause);
}
