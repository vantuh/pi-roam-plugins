// What an agent reads of a GitHub repository or a folder in it: the description, the facts, the README and the files.

/** The most paths listed for a repository or a folder. */
const TREE_MAX = 300;

/** Its `name` (`owner/repo`), what was asked for, and the API's answers about it. */
type Repository = {
	readonly name: string;
	readonly defaultBranch: string;
	readonly ref: string;
	/** `""`: the repository's top. */
	readonly folder: string;
	readonly info: Record<string, unknown>;
	readonly tree: Record<string, unknown>;
	readonly readme: Record<string, unknown>;
};

/** What GitHub gave, as a page's address, title and Markdown. */
export type GitHubPage = { readonly url: string; readonly title: string; readonly markdown: string };

export function repositoryPage({ name, defaultBranch, ref, folder, info, tree, readme }: Repository): GitHubPage {
	const prefix = folder === "" ? "" : `${folder}/`;
	const files = (Array.isArray(tree.tree) ? tree.tree : []).flatMap((entry) => {
		const { path, type } = record(entry);
		return typeof path === "string" && path.startsWith(prefix) && path !== folder
			? [{ path: path.slice(prefix.length), dir: type === "tree" }]
			: [];
	});
	const readmeText =
		typeof readme.content === "string" ? Buffer.from(readme.content, "base64").toString("utf8") : undefined;
	const facts = [
		typeof info.stargazers_count === "number" ? `Stars: ${info.stargazers_count}` : undefined,
		typeof info.forks_count === "number" ? `Forks: ${info.forks_count}` : undefined,
		typeof info.language === "string" ? `Language: ${info.language}` : undefined,
		`Default branch: ${defaultBranch}${ref === defaultBranch ? "" : ` (showing ${ref})`}`,
		typeof record(info.license).spdx_id === "string" ? `License: ${record(info.license).spdx_id}` : undefined,
		typeof info.pushed_at === "string" ? `Last push: ${info.pushed_at.slice(0, 10)}` : undefined,
		info.archived === true ? "Archived" : undefined,
		info.fork === true
			? `Fork of ${String(record(record(info.parent)).full_name ?? "another repository")}`
			: undefined,
		Array.isArray(info.topics) && info.topics.length > 0 ? `Topics: ${info.topics.join(", ")}` : undefined,
	].filter((fact) => fact !== undefined);
	// Two levels, or one when two would be too many: the shape of the repository, not every path in it.
	const within = (depth: number) => files.filter((entry) => entry.path.split("/").length <= depth);
	const depth = within(2).length <= TREE_MAX ? 2 : 1;
	const shown = within(depth);
	const listed = shown.slice(0, TREE_MAX).map((entry) => `${entry.path}${entry.dir ? "/" : ""}`);
	const more = shown.length > TREE_MAX ? `\n… ${shown.length - TREE_MAX} more` : "";
	const levels = shown.length < files.length ? `, ${depth === 1 ? "the top level" : "two levels"} shown` : "";
	const cut = tree.truncated === true ? "\n(GitHub cut the list short: the repository is very large.)" : "";
	const where = folder === "" ? "" : ` — ${folder}`;
	// The title is the page's heading (web_fetch writes it); the README first, then the files it is about.
	const readmeName = String(readme.path ?? "README");
	const markdown = [
		typeof info.description === "string" && info.description !== "" ? info.description : undefined,
		[...facts, `Files: ${files.length}${readmeText === undefined ? "" : `, listed after ${readmeName}`}`]
			.map((fact) => `- ${fact}`)
			.join("\n"),
		`Read a file with web_fetch on https://github.com/${name}/blob/${ref}/<path>; clone it for more: git clone https://github.com/${name}.git`,
		readmeText === undefined ? undefined : `## ${readmeName}\n\n${readmeText}`,
		`## Files${where} (${files.length}${levels})\n\n\`\`\`\n${listed.join("\n")}${more}${cut}\n\`\`\``,
	]
		.filter((part) => part !== undefined)
		.join("\n\n");
	const url = folder === "" ? `https://github.com/${name}` : `https://github.com/${name}/tree/${ref}/${folder}`;
	return { url, title: `${name}${where}`, markdown };
}

/** `value` if it is an object, else an empty one. */
export function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}
