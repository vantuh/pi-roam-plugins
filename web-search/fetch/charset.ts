// A page's bytes as text, in the charset it was written in.

/**
 * The body decoded with the charset the response names: a BOM first, then its Content-Type, then an HTML `<meta>`,
 * then UTF-8. A label TextDecoder doesn't know falls back to UTF-8 too.
 */
export function decodeBody(body: Uint8Array, contentType: string, isHtml: boolean): string {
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
