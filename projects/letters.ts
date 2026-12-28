// A project's two letters, its sign in the coding rail.

/** The first letters of `name`'s first two words ("pi-roam-plugins": PR), or a single word's first two ("glabscope": GL). */
export function lettersOf(name: string): string {
	const [first = "", second] = name.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
	const letters = second === undefined ? [...first].slice(0, 2) : [[...first][0], [...second][0]];
	return letters.join("").toLocaleUpperCase();
}
