// Short names for tools and what groups them. Pi Roam names a plugin's tool `<owner>__<plugin>__<kind>__<verb>` and its
// namespace the same without the verb, so in a narrow column all of one plugin's tools read alike.

/** What a namespace says of itself in short, each longer than the one before: `team`, for `vantuh__team__team`. */
export function groupNames(name: string): string[] {
	const [owner, ...rest] = name.split(/__|\./);
	// `pi__subagents__tools`, `pi__tools__coding`: here every row is of tools.
	const own = rest.filter((word) => word !== "tools");
	return [own[0] ?? rest[0] ?? owner!, own.join("__"), rest.join("__"), name].filter((short) => short !== "");
}

/** What a tool says of itself in short: `open`, `terminals__open`, then all of it. `web_search` has nothing to leave out. */
export function toolNames(name: string): string[] {
	const at = name.lastIndexOf("__");
	if (at <= 0) return [name];
	const verb = name.slice(at + 2);
	return [verb, ...groupNames(name.slice(0, at)).map((group) => `${group}__${verb}`), name];
}

/** For each name the first of its short ones that none of the others could go by too. */
export function shortNames(
	names: readonly (readonly [name: string, shorts: readonly string[]])[],
): Map<string, string> {
	return new Map(
		names.map(([name, shorts]) => [
			name,
			shorts.find((short) => names.every(([other, theirs]) => other === name || !theirs.includes(short))) ?? name,
		]),
	);
}
