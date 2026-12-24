// Small HTML helpers shared by the result-page parsers and the page reader: entities decoded, tags dropped, white space
// folded. Pure, no Pi Roam imports, so the search and fetch code can be tested alone.

const ENTITIES: Readonly<Record<string, string>> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	ndash: "–",
	mdash: "—",
	hellip: "…",
	laquo: "«",
	raquo: "»",
	lsquo: "‘",
	rsquo: "’",
	ldquo: "“",
	rdquo: "”",
	middot: "·",
	bull: "•",
	copy: "©",
	reg: "®",
	trade: "™",
};

/** `text` with its HTML character references decoded; an unknown one is kept as it is. */
export function decode(text: string): string {
	return text.replace(/&(#x?[0-9a-f]+|[a-z]+[0-9]*);/gi, (whole, key: string) => {
		if (key.startsWith("#")) {
			const hex = key[1] === "x" || key[1] === "X";
			const code = hex ? Number.parseInt(key.slice(2), 16) : Number.parseInt(key.slice(1), 10);
			return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
		}
		return ENTITIES[key.toLowerCase()] ?? whole;
	});
}

/** The text of an HTML fragment on one line: tags dropped, entities decoded, white space folded. */
export function plain(html: string): string {
	return decode(html.replace(/<[^>]*>/g, ""))
		.replace(/\s+/g, " ")
		.trim();
}

/** The rows with a URL seen before left out, in order. */
export function dedupe<T extends { readonly url: string }>(rows: readonly T[]): T[] {
	const seen = new Set<string>();
	return rows.filter((row) => {
		if (seen.has(row.url)) return false;
		seen.add(row.url);
		return true;
	});
}
