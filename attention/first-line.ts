// A request's words as one plain line for a narrow row.

/** The first line of Markdown `text` with something to read, without Markdown's signs. */
export function firstLine(text: string): string {
	for (const line of text.split("\n")) {
		const plain = line
			.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)+/, "")
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/\*\*|__|`/g, "")
			.trim();
		if (/[\p{L}\p{N}]/u.test(plain)) return plain;
	}
	return "";
}
