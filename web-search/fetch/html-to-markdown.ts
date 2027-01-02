// An HTML page's title and main content as Markdown: linkedom reads it, Readability finds the article (Defuddle where
// that one leaves too much out), Turndown writes it. A page without an article (often one built by scripts) gives its
// whole body, menus and page chrome left out, instead of nothing.

import { Readability } from "@mozilla/readability";
// Defuddle's core build is self-contained; its `node` entry requires the package entry of linkedom (see below).
import DefuddleBuild from "defuddle";
// The self-contained build: the package entry requires the optional `canvas` addon, which Pi's bundler cannot resolve.
import { parseHTML } from "linkedom/worker";
import TurndownService from "turndown";

/** The site around the page, left out before Readability reads it: it keeps them on a short page. */
const AROUND = "nav, aside, footer, dialog, [role=navigation], [role=contentinfo], [role=dialog], [aria-hidden=true]";
/** What the whole-body fallback leaves out besides: a page's own header and what never is text. */
const CHROME = `${AROUND}, script, style, noscript, iframe, template, svg, header, form, button`;

/** Markdown this long or longer is a page's text; shorter is a stub (or a script's placeholder). */
export const USEFUL_MIN = 500;

/** A page's title, its main content, and a note when that looks incomplete. */
type Extracted = { readonly title: string; readonly markdown: string; readonly note?: string };

/**
 * The page's title and main content as Markdown: Readability's article, unless it kept less than `USEFUL_MIN`, less
 * than half the page's visible text, or left out the opening paragraph of the page's `<main>` (it keeps one of a page's
 * many `<section>`s, as on MDN, or a product page's cart drawer); then Defuddle's, if it has half again as much text,
 * or the opening Readability left out; the page's `<main>` or whole body, chrome left out, when neither found an
 * article.
 */
export async function fromHtml(html: string, base: string): Promise<Extracted> {
	const { document } = parseHTML(html);
	absolutize(document, base);
	unwrapDataImages(document);
	for (const element of document.querySelectorAll(AROUND)) element.remove();
	const documentTitle = collapseSpaces(document.title ?? "");
	const cleaned = document.toString();
	// Readability and Defuddle change the document they read: each reads its own copy.
	const article = new Readability(parseHTML(cleaned).document).parse();
	const title = collapseSpaces(article?.title ?? "") || documentTitle;
	const readable = article?.content ? turndown.turndown(article.content) : "";
	const kept = textLength(readable);
	const page = parseHTML(cleaned).document;
	const opening = openingOf(page);
	const visible = visibleTextLength(page);
	const hasOpening = (markdown: string) => opening === undefined || words(markdown).includes(opening);
	if (kept >= USEFUL_MIN && kept >= visible * 0.5 && hasOpening(readable)) return { title, markdown: readable };
	const defuddled = await defuddle(cleaned, base);
	if (
		defuddled !== undefined &&
		defuddled.length >= USEFUL_MIN &&
		(textLength(defuddled) >= kept * 1.5 || (!hasOpening(readable) && hasOpening(defuddled)))
	)
		return { title, markdown: defuddled };
	if (kept > 0) return { title, markdown: readable, ...incomplete(html, kept, visible) };
	for (const element of document.querySelectorAll(CHROME)) element.remove();
	const body = largestOf(document, "main, [role=main], article")?.innerHTML ?? document.body?.innerHTML ?? "";
	const markdown = body.trim() === "" ? "" : turndown.turndown(body);
	return { title, markdown, ...incomplete(html, textLength(markdown), visible) };
}

/** A paragraph this long is the start of a page's text (shorter ones are notes, captions, bylines). */
const OPENING_MIN = 80;

/** The start of the first real paragraph of the page's `<main>` (or `<article>`), as `words` gives it; none without. */
function openingOf(document: Document): string | undefined {
	const main = largestOf(document, "main, [role=main], article");
	for (const paragraph of main?.querySelectorAll("p") ?? []) {
		const text = words(paragraph.textContent ?? "");
		if (text.length >= OPENING_MIN) return text.slice(0, OPENING_MIN);
	}
	return undefined;
}

/** Text or Markdown as bare words: link targets, emphasis, code and heading marks left out, white space folded. */
function words(text: string): string {
	return collapseSpaces(text.replace(/\]\([^)\s]*\)?/g, "").replace(/[*_`[\]#>|]/g, ""));
}

/** Defuddle's article of `html` as Markdown (through the same Turndown), or none when it fails or finds none. */
async function defuddle(html: string, url: string): Promise<string | undefined> {
	const { document } = parseHTML(html);
	Object.defineProperty(document, "location", { value: new URL(url), configurable: true });
	// Defuddle reports its own failures on console.error: they are kept off the worker's log.
	const original = console.error;
	console.error = (...args: unknown[]) => {
		if (!/^Defuddle/.test(String(args[0]))) original(...args);
	};
	try {
		const { content } = new Defuddle(document as unknown as Document, { url }).parse();
		return typeof content === "string" && content.trim() !== "" ? collapse(turndown.turndown(content)) : undefined;
	} catch {
		return undefined;
	} finally {
		console.error = original;
	}
}

/** The note for a page whose text came out short: built by scripts, or only part of what the page shows. */
function incomplete(html: string, kept: number, visible: number): { note?: string } {
	if (kept >= USEFUL_MIN) return {};
	const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].some(([, attrs]) =>
		executable(/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs ?? "")?.[1]),
	);
	if (visible < USEFUL_MIN && scripts)
		return { note: "The page builds its text with JavaScript: what came back may be only a placeholder." };
	if (visible >= USEFUL_MIN)
		return { note: `Only ${kept} of the page's ${visible} characters of visible text could be read as its content.` };
	return {};
}

/** Whether a `<script>` of `type` runs (the HTML spec's JavaScript types, a module, or none): a data block doesn't. */
function executable(type: string | undefined): boolean {
	const mime = (type ?? "").split(";")[0]!.trim().toLowerCase();
	return mime === "" || mime === "module" || /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/.test(mime);
}

/** The visible text's length of `document` (a copy: it drops what never renders). */
function visibleTextLength(document: Document): number {
	for (const node of document.querySelectorAll("script, style, noscript, template")) node.remove();
	return collapseSpaces(document.body?.textContent ?? "").length;
}

/** Markdown's length as text: link targets and images left out, so long addresses don't count as content. */
function textLength(markdown: string): number {
	return collapseSpaces(markdown.replace(/\]\([^)\s]*\)?/g, "]").replace(/!\[[^\]]*\]?/g, "")).length;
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

/**
 * Defuddle's class: its build is UMD, so the module itself is the class, while its typings read the CommonJS default
 * import as the module with the class at `default`.
 */
const Defuddle = DefuddleBuild as unknown as typeof DefuddleBuild.default;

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

/** Markdown with its runs of blank lines folded. */
export const collapse = (markdown: string): string => markdown.replace(/\n{3,}/g, "\n\n").trim();

const collapseSpaces = (text: string): string => text.replace(/\s+/g, " ").trim();
