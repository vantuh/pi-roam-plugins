// GitHub for `web_fetch`: a repository (or a folder of it) read through GitHub's API as its description, its files and
// its README; a file read raw from `raw.githubusercontent.com`, a private repository's through the API. GitHub's HTML pages are mostly the site around the code
// (a file's page builds its text with JavaScript), so these read what an agent wants instead. Other GitHub pages
// (issues, pull requests, releases) are left to the ordinary page reader. Repository reads follow what pi-web-access's
// `github-api.ts` (MIT, Nico Bailon) asks for, through `fetch` rather than its clone of the repository.
//
// The API allows 60 requests an hour without a token: `GITHUB_TOKEN`, `GH_TOKEN` or the GitHub CLI's sign-in
// (`gh auth token`) raises it to 5000 and lets private repositories be read. It goes to `api.github.com` alone, also when
// that redirects, and into no answer or error. When the API refuses (its limit, a
// repository it doesn't show), the caller falls back to the HTML page.

import { execFile } from "node:child_process";
import { readBody } from "./page.ts";

/** What a github.com address names: a repository, a folder (`tree`) or a file (`blob`) at a ref. */
export type GitHubTarget = {
	readonly owner: string;
	readonly repo: string;
	readonly kind: "repo" | "tree" | "blob";
	/** The rest of the path after `tree/` or `blob/`: the ref, then the path in it (a ref may hold slashes). */
	readonly rest?: string;
};

/** The first path parts of github.com that are no repository's owner. */
const NOT_OWNERS = new Set([
	"about",
	"apps",
	"collections",
	"customer-stories",
	"enterprise",
	"events",
	"explore",
	"features",
	"login",
	"marketplace",
	"new",
	"notifications",
	"orgs",
	"organizations",
	"pricing",
	"search",
	"settings",
	"signup",
	"sponsors",
	"topics",
	"trending",
	"users",
]);

/** The repository, folder or file a github.com address names; none for any other page. */
export function gitHubTarget(address: string): GitHubTarget | undefined {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return undefined;
	}
	if (url.hostname !== "github.com" && url.hostname !== "www.github.com") return undefined;
	if (url.search !== "") return undefined;
	const parts = url.pathname.split("/").filter((part) => part !== "");
	const [owner, rawRepo, kind, ...rest] = parts;
	if (owner === undefined || rawRepo === undefined || NOT_OWNERS.has(owner.toLowerCase())) return undefined;
	const repo = rawRepo.replace(/\.git$/, "");
	if (kind === undefined) return { owner, repo, kind: "repo" };
	if ((kind === "tree" || kind === "blob") && rest.length > 0)
		return { owner, repo, kind, rest: rest.map(decodeURIComponent).join("/") };
	return undefined;
}

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
/** A file's own bytes from the API, instead of JSON about it. */
const RAW_TYPE = "application/vnd.github.raw+json";
const TIMEOUT_MS = 20_000;
/** The most paths listed for a repository or a folder. */
const TREE_MAX = 300;
/** A file larger than this is not read raw (the page reader's own bound). */
const FILE_MAX = 5 * 1024 * 1024;

/** What `readGitHub` read: the page's title and Markdown, or none when GitHub refused (the HTML page is read then). */
export type GitHubPage = { readonly url: string; readonly title: string; readonly markdown: string };

/** Thrown for a file that is no text (an image, an archive): the message the model reads. */
export class GitHubBinary extends Error {}

/** A GitHub file read raw that is a PDF: its bytes, for the PDF reader. */
export type GitHubPdf = { readonly kind: "pdf"; readonly url: string; readonly bytes: Uint8Array };

export type GitHubDeps = {
	readonly fetch?: typeof globalThis.fetch;
	/** The token for the API (by default `GITHUB_TOKEN`, `GH_TOKEN`, then `gh auth token`, asked once). */
	readonly token?: () => Promise<string | undefined>;
};

export function createGitHubReader({ fetch: fetchImpl = globalThis.fetch, token = defaultToken() }: GitHubDeps = {}) {
	/** The API's answer at `path`; none when it refuses. */
	async function ask(path: string, accept: string, signal: AbortSignal): Promise<Response | undefined> {
		const auth = await token();
		let url = `${API}${path}`;
		// A renamed repository is a redirect or two within the API; one to any other host is not followed.
		for (let hop = 0; hop < 4 && url.startsWith(`${API}/`); hop++) {
			const res = await fetchImpl(url, {
				headers: {
					accept,
					"x-github-api-version": "2022-11-28",
					"user-agent": "vantuh-web-search",
					...(auth === undefined ? {} : { authorization: `Bearer ${auth}` }),
				},
				redirect: "manual",
				signal,
			});
			if (res.ok) return res;
			await res.body?.cancel().catch(() => {});
			const to = res.headers.get("location");
			if (res.status < 300 || res.status > 399 || to === null) return undefined;
			url = new URL(to, url).href;
		}
		return undefined;
	}

	async function api(path: string, signal: AbortSignal): Promise<unknown> {
		return (await ask(path, "application/vnd.github+json", signal))?.json();
	}

	/** The file at `path` of `ref` through the API, with the token: a private repository's. */
	async function privateFile(
		target: GitHubTarget,
		ref: string,
		path: string,
		signal: AbortSignal,
	): Promise<Response | undefined> {
		if ((await token()) === undefined) return undefined;
		const at = `/repos/${target.owner}/${target.repo}/contents/${encoded(path)}?ref=${encodeURIComponent(ref)}`;
		const res = await ask(at, RAW_TYPE, signal);
		// A folder comes as JSON.
		if (res?.headers.get("content-type")?.startsWith(RAW_TYPE) !== false) return res;
		await res.body?.cancel().catch(() => {});
		return undefined;
	}

	/** The file at `rest` (a ref, then a path: each split of it is tried, the shortest ref first) read raw. */
	async function file(target: GitHubTarget, signal: AbortSignal): Promise<GitHubPage | GitHubPdf | undefined> {
		const parts = (target.rest ?? "").split("/");
		for (let at = 1; at < parts.length && at <= 4; at++) {
			const ref = parts.slice(0, at).join("/");
			const path = parts.slice(at).join("/");
			const raw = `${RAW}/${target.owner}/${target.repo}/${ref}/${encoded(path)}`;
			let res = await fetchImpl(raw, { headers: { "user-agent": "vantuh-web-search" }, signal });
			const open = res.status !== 404;
			if (!open) {
				await res.body?.cancel().catch(() => {});
				const found = await privateFile(target, ref, path, signal);
				if (found === undefined) continue;
				res = found;
			}
			if (!res.ok) {
				await res.body?.cancel().catch(() => {});
				return undefined;
			}
			const bytes = res.body === null ? new Uint8Array() : await readBody(res.body, FILE_MAX);
			if (bytes === undefined) throw new GitHubBinary(`${path} is larger than 5 MB: not read.`);
			const url = `https://github.com/${target.owner}/${target.repo}/blob/${ref}/${path}`;
			if (/\.pdf$/i.test(path)) return { kind: "pdf", url: open ? raw : url, bytes };
			if (binary(bytes)) {
				const command = open ? `curl -LO ${raw}` : `gh repo clone ${target.owner}/${target.repo}`;
				throw new GitHubBinary(`${path} is no text file. Download it with a shell command: ${command}`);
			}
			const text = new TextDecoder().decode(bytes);
			const fence = "`".repeat(Math.max(3, longestRun(text, "`") + 1));
			const language = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";
			const markdown = /\.(?:md|markdown|mdx)$/i.test(path) ? text : `${fence}${language}\n${text}\n${fence}`;
			return {
				url,
				title: `${target.owner}/${target.repo}: ${path} (${ref})`,
				markdown: open ? `Raw: ${raw}\n\n${markdown}` : markdown,
			};
		}
		return undefined;
	}

	/** The repository's description, its files under `folder` and the README there. */
	async function repository(target: GitHubTarget, signal: AbortSignal): Promise<GitHubPage | undefined> {
		const name = `${target.owner}/${target.repo}`;
		const info = record(await api(`/repos/${name}`, signal));
		const defaultBranch = typeof info.default_branch === "string" ? info.default_branch : undefined;
		if (defaultBranch === undefined) return undefined;
		const { ref, folder } = await refAndFolder(target, defaultBranch, name, signal);
		if (ref === undefined) return undefined;
		const tree = record(await api(`/repos/${name}/git/trees/${encodeURIComponent(ref)}?recursive=1`, signal));
		const entries = (Array.isArray(tree.tree) ? tree.tree : []).flatMap((entry) => {
			const { path, type } = record(entry);
			return typeof path === "string" ? [{ path, dir: type === "tree" }] : [];
		});
		const prefix = folder === "" ? "" : `${folder}/`;
		const inFolder = entries.filter((entry) => entry.path.startsWith(prefix) && entry.path !== folder);
		const readmePath = `/repos/${name}/readme${folder === "" ? "" : `/${folder.split("/").map(encodeURIComponent).join("/")}`}`;
		const readme = record(await api(`${readmePath}?ref=${encodeURIComponent(ref)}`, signal));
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
		const within = (depth: number) =>
			inFolder.filter((entry) => entry.path.slice(prefix.length).split("/").length <= depth);
		const depth = within(2).length <= TREE_MAX ? 2 : 1;
		const shown = within(depth);
		const listed = shown
			.slice(0, TREE_MAX)
			.map((entry) => `${entry.path.slice(prefix.length)}${entry.dir ? "/" : ""}`);
		const more = shown.length > TREE_MAX ? `\n… ${shown.length - TREE_MAX} more` : "";
		const levels = shown.length < inFolder.length ? `, ${depth === 1 ? "the top level" : "two levels"} shown` : "";
		const cut = tree.truncated === true ? "\n(GitHub cut the list short: the repository is very large.)" : "";
		const where = folder === "" ? "" : ` — ${folder}`;
		// The title is the page's heading (web_fetch writes it); the README first, then the files it is about.
		const readmeName = String(readme.path ?? "README");
		const markdown = [
			typeof info.description === "string" && info.description !== "" ? info.description : undefined,
			[...facts, `Files: ${inFolder.length}${readmeText === undefined ? "" : `, listed after ${readmeName}`}`]
				.map((fact) => `- ${fact}`)
				.join("\n"),
			`Read a file with web_fetch on https://github.com/${name}/blob/${ref}/<path>; clone it for more: git clone https://github.com/${name}.git`,
			readmeText === undefined ? undefined : `## ${readmeName}\n\n${readmeText}`,
			`## Files${where} (${inFolder.length}${levels})\n\n\`\`\`\n${listed.join("\n")}${more}${cut}\n\`\`\``,
		]
			.filter((part) => part !== undefined)
			.join("\n\n");
		const url = folder === "" ? `https://github.com/${name}` : `https://github.com/${name}/tree/${ref}/${folder}`;
		return { url, title: `${name}${where}`, markdown };
	}

	/** The ref and the folder a `tree/<rest>` names: the longest of its first parts that is a branch or a tag. */
	async function refAndFolder(
		target: GitHubTarget,
		defaultBranch: string,
		name: string,
		signal: AbortSignal,
	): Promise<{ ref?: string; folder: string }> {
		if (target.kind === "repo") return { ref: defaultBranch, folder: "" };
		const parts = (target.rest ?? "").split("/");
		for (let at = 1; at <= parts.length && at <= 4; at++) {
			const ref = parts.slice(0, at).join("/");
			// A whole commit sha, the default branch, or a ref GitHub knows.
			if (/^[0-9a-f]{40}$/i.test(ref) || ref === defaultBranch) return { ref, folder: parts.slice(at).join("/") };
			const found = await api(`/repos/${name}/commits/${encodeURIComponent(ref)}`, signal);
			if (found !== undefined) return { ref, folder: parts.slice(at).join("/") };
		}
		return { folder: "" };
	}

	return {
		/** What `address` names on GitHub, read; none when it names no repository or file, or GitHub refused. */
		async read(address: string, signal: AbortSignal): Promise<GitHubPage | GitHubPdf | undefined> {
			const target = gitHubTarget(address);
			if (target === undefined) return undefined;
			const own = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
			try {
				return target.kind === "blob" ? await file(target, own) : await repository(target, own);
			} catch (error) {
				if (error instanceof GitHubBinary || signal.aborted) throw error;
				// A timeout or a network failure: the HTML page gets its turn.
				return undefined;
			}
		},
	};
}

/** The token: `GITHUB_TOKEN`, `GH_TOKEN`, else the GitHub CLI's, asked once per process (none: unauthenticated). */
function defaultToken(): () => Promise<string | undefined> {
	let asked: Promise<string | undefined> | undefined;
	return () => {
		const env = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
		if (env) return Promise.resolve(env);
		asked ??= new Promise((resolve) => {
			execFile("gh", ["auth", "token"], { timeout: 5000 }, (error, stdout) => {
				const found = String(stdout ?? "").trim();
				resolve(error === null && found !== "" ? found : undefined);
			});
		});
		return asked;
	};
}

/** `path` as a part of an address. */
const encoded = (path: string): string => path.split("/").map(encodeURIComponent).join("/");

/** Bytes that hold a NUL in their first 8 KiB: no text. */
function binary(bytes: Uint8Array): boolean {
	return bytes.subarray(0, 8192).includes(0);
}

function longestRun(text: string, char: string): number {
	let most = 0;
	let run = 0;
	for (const c of text) {
		run = c === char ? run + 1 : 0;
		if (run > most) most = run;
	}
	return most;
}

function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}
