// A PDF's text for `web_fetch`, through unpdf (PDF.js built to run without a browser), as pi-web-access reads one
// without a service: each page's text under a `## Page n` heading, the title from the document's own metadata or its
// file name. A scanned PDF (pages of images) has no text to give: that is said, not answered empty.

import { extractText, getDocumentProxy, getMeta } from "unpdf";

/** The most pages read: a longer PDF's first pages, and a note saying so. */
export const PDF_PAGES_MAX = 300;
/** The most bytes of a PDF read (a PDF is larger than a page's HTML for the same text). */
export const PDF_BYTES_MAX = 20 * 1024 * 1024;

export type PdfText = { readonly title: string; readonly markdown: string; readonly note?: string };

export async function pdfText(bytes: Uint8Array, url: string): Promise<PdfText> {
	// PDF.js takes the buffer over: it gets a copy.
	const pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
	try {
		const { totalPages, text } = await extractText(pdf, { mergePages: false });
		const shown = text.slice(0, PDF_PAGES_MAX);
		const meta = await getMeta(pdf).catch(() => undefined);
		const metaTitle = typeof meta?.info?.Title === "string" ? meta.info.Title.trim() : "";
		const title = metaTitle || fileName(url);
		const pages = shown.map((page, at) => `## Page ${at + 1}\n\n${tidy(page)}`);
		const words = shown.join(" ").trim();
		const notes = [
			totalPages > PDF_PAGES_MAX ? `Only the first ${PDF_PAGES_MAX} of ${totalPages} pages were read.` : undefined,
			// A scanned page gives no text, or a stray character or two.
			words.length < 10 * Math.max(1, shown.length)
				? "The PDF has almost no text: it may be scanned pages (images), which can't be read as text here."
				: undefined,
		].filter((note) => note !== undefined);
		return {
			title,
			markdown: `PDF, ${totalPages} page${totalPages === 1 ? "" : "s"}.\n\n${pages.join("\n\n")}`,
			...(notes.length === 0 ? {} : { note: notes.join(" ") }),
		};
	} finally {
		await pdf.destroy().catch(() => {});
	}
}

/** Whether `bytes` start as a PDF does. */
export function looksLikePdf(bytes: Uint8Array): boolean {
	return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
}

/** A page's text with its lines' trailing white space and runs of blank lines folded. */
function tidy(text: string): string {
	return text
		.split("\n")
		.map((line) => line.replace(/[ \t]+$/g, ""))
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function fileName(url: string): string {
	try {
		const last = new URL(url).pathname
			.split("/")
			.filter((part) => part !== "")
			.at(-1);
		return last === undefined ? "" : decodeURIComponent(last);
	} catch {
		return "";
	}
}
