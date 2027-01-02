// The part of a page that one call answers: from an offset, as much as the tool's output limits hold.

import { type Page, PageUnavailable } from "./page.ts";

/** What the harness keeps of one tool result; the tool declares it and `pagePart` pages to fit it. */
export const OUTPUT_LIMITS = { maxBytes: 50 * 1024, maxLines: 2000 } as const;
/** The most characters one part has. */
export const CHARS_MAX = 40_000;

// Room left under the limits for what `pagePart` doesn't count exactly.
const BYTES_MARGIN = 512;
const LINES_MARGIN = 10;

/** A part of a page: its text from `offset`, and where the next part starts when there is more. */
type PagePart = {
	readonly url: string;
	readonly title?: string;
	readonly text: string;
	readonly offset: number;
	readonly total: number;
	readonly nextOffset?: number;
	/** The page's text looks incomplete: why. */
	readonly note?: string;
};

/**
 * The page's Markdown from `offset`, at most `maxChars` characters and never past the tool's output limits (which
 * cut a result without saying where), never inside a surrogate pair, at least one character. An offset past the end
 * is an error.
 */
export function pagePart(page: Page, offset: number, maxChars: number): PagePart {
	const total = page.markdown.length;
	const head = {
		url: page.url,
		...(page.title === "" ? {} : { title: page.title }),
		...(page.note === undefined ? {} : { note: page.note }),
	};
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
	const note = part.note === undefined ? "" : `\n\n[${part.note}]`;
	if (part.total === 0) return `${head}\n\n(The page has no readable text; it may need JavaScript or a login.)${note}`;
	return `${head}\n\n${part.text}${partNote(part.offset, part.nextOffset, part.total)}${note}`;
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
