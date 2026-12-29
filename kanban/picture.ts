// What a file is by its first bytes: a name and a caller can say anything.

/** The pictures told by their bytes, each by how its file begins (`?`: any byte). */
const PICTURES: readonly (readonly [type: string, start: string])[] = [
	["image/png", "\x89PNG\r\n\x1a\n"],
	["image/jpeg", "\xff\xd8\xff"],
	["image/gif", "GIF8"],
	["image/webp", "RIFF????WEBP"],
];

/**
 * The type of a file that starts with `bytes`: the picture it is, else what it was `said` to be, but none (`""`) where
 * that names a picture it isn't.
 */
export function typeOf(bytes: Uint8Array, said: string): string {
	const is = ([, start]: (typeof PICTURES)[number]) =>
		[...start].every((char, at) => char === "?" || bytes[at] === char.charCodeAt(0));
	const picture = PICTURES.find(is);
	return picture?.[0] ?? (PICTURES.some(([type]) => type === said) ? "" : said);
}
