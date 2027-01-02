// GitHub through its API and raw files, and PDFs through unpdf, on a mocked web.

import assert from "node:assert/strict";
import { test } from "node:test";
import { gitHubTarget } from "../fetch/github.ts";
import { createPageReader, PageUnavailable } from "../fetch/page.ts";
import { tinyPdf } from "./pdf-fixture.ts";

type Call = { url: string; auth?: string };

/** A fake web: `routes` by the whole address; anything else is a 404. */
function web(routes: Record<string, () => Response>) {
	const calls: Call[] = [];
	const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
		const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
		calls.push({ url: String(url), ...(auth === undefined ? {} : { auth }) });
		const route = routes[String(url)];
		return route === undefined ? new Response("Not Found", { status: 404 }) : route();
	}) as typeof globalThis.fetch;
	return { fetch, calls };
}
const json = (value: unknown) => () =>
	new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
const reader = (w: ReturnType<typeof web>) => createPageReader({ fetch: w.fetch, gitHubToken: async () => "tok-1" });

const API = "https://api.github.com/repos/acme/tool";
const REPO = {
	full_name: "acme/tool",
	description: "A tool that does things.",
	default_branch: "main",
	stargazers_count: 42,
	forks_count: 3,
	language: "TypeScript",
	license: { spdx_id: "MIT" },
	pushed_at: "2026-12-20T10:00:00Z",
	topics: ["cli", "agents"],
};
const TREE = {
	tree: [
		{ path: "README.md", type: "blob" },
		{ path: "src", type: "tree" },
		{ path: "src/index.ts", type: "blob" },
		{ path: "src/cli", type: "tree" },
		{ path: "src/cli/main.ts", type: "blob" },
	],
	truncated: false,
};
const readme = (text: string, path = "README.md") => json({ path, content: Buffer.from(text).toString("base64") });

test("github.com addresses: a repository, a folder, a file; other GitHub pages are ordinary pages", () => {
	assert.deepEqual(gitHubTarget("https://github.com/acme/tool"), { owner: "acme", repo: "tool", kind: "repo" });
	assert.deepEqual(gitHubTarget("https://github.com/acme/tool.git"), { owner: "acme", repo: "tool", kind: "repo" });
	assert.deepEqual(gitHubTarget("https://github.com/acme/tool/tree/main/src"), {
		owner: "acme",
		repo: "tool",
		kind: "tree",
		rest: "main/src",
	});
	assert.equal(gitHubTarget("https://github.com/acme/tool/blob/main/a b.ts")?.rest, "main/a b.ts");
	assert.equal(gitHubTarget("https://github.com/acme/tool/issues/3"), undefined);
	assert.equal(gitHubTarget("https://github.com/trending/rust"), undefined);
	assert.equal(gitHubTarget("https://github.com/acme"), undefined);
	assert.equal(gitHubTarget("https://gitlab.com/acme/tool"), undefined);
});

test("a repository: its description, facts, two levels of files and README, through the API with the token", async () => {
	const w = web({
		[API]: json(REPO),
		[`${API}/git/trees/main?recursive=1`]: json(TREE),
		[`${API}/readme?ref=main`]: readme("# Tool\n\nUse it well."),
	});
	const page = await reader(w).read("https://github.com/acme/tool");
	assert.equal(page.title, "acme/tool");
	assert.match(page.markdown, /^A tool that does things\./);
	assert.match(page.markdown, /- Files: 5, listed after README\.md/);
	assert.ok(page.markdown.indexOf("## README.md") < page.markdown.indexOf("## Files"), "the README first");
	assert.match(
		page.markdown,
		/- Stars: 42\n- Forks: 3\n- Language: TypeScript\n- Default branch: main\n- License: MIT/,
	);
	assert.match(
		page.markdown,
		/## Files \(5, two levels shown\)\n\n```\nREADME\.md\nsrc\/\nsrc\/index\.ts\nsrc\/cli\/\n```/,
	);
	assert.match(page.markdown, /## README\.md\n\n# Tool\n\nUse it well\./);
	assert.ok(w.calls.every((c) => c.auth === "Bearer tok-1"));
});

test("a folder on a branch with a slash: its files relative to it, and its own README", async () => {
	const w = web({
		[API]: json(REPO),
		[`${API}/commits/feature`]: () => new Response("no", { status: 422 }),
		[`${API}/commits/feature%2Fx`]: json({ sha: "abc" }),
		[`${API}/git/trees/feature%2Fx?recursive=1`]: json(TREE),
		[`${API}/readme/src?ref=feature%2Fx`]: readme("Sources.", "src/README.md"),
	});
	const page = await reader(w).read("https://github.com/acme/tool/tree/feature/x/src");
	assert.equal(page.url, "https://github.com/acme/tool/tree/feature/x/src");
	assert.match(page.markdown, /Default branch: main \(showing feature\/x\)/);
	assert.match(page.markdown, /## Files — src \(3\)\n\n```\nindex\.ts\ncli\/\ncli\/main\.ts\n```/);
	assert.match(page.markdown, /## src\/README\.md\n\nSources\./);
});

test("a file: read raw (no API), code fenced with its language, Markdown as it is; a binary is refused", async () => {
	const w = web({
		"https://raw.githubusercontent.com/acme/tool/main/src/index.ts": () => new Response("export const a = 1;\n"),
		"https://raw.githubusercontent.com/acme/tool/main/docs/guide.md": () => new Response("# Guide\n\nRead me."),
		"https://raw.githubusercontent.com/acme/tool/main/logo.png": () =>
			new Response(Uint8Array.from([0x89, 0x50, 0, 0])),
	});
	const pages = reader(w);
	const code = await pages.read("https://github.com/acme/tool/blob/main/src/index.ts");
	assert.equal(code.title, "acme/tool: src/index.ts (main)");
	assert.match(code.markdown, /```ts\nexport const a = 1;\n\n```/);
	assert.equal(w.calls.filter((c) => c.url.includes("api.github.com")).length, 0);
	assert.match(
		(await pages.read("https://github.com/acme/tool/blob/main/docs/guide.md")).markdown,
		/\n\n# Guide\n\nRead me\.$/,
	);
	await assert.rejects(pages.read("https://github.com/acme/tool/blob/main/logo.png"), /no text file/);
});

test("a private repository's file: through the API with the token, which goes to no other host", async () => {
	const moved = "https://api.github.com/repositories/7/contents/src/index.ts?ref=main";
	const raw = (body: BodyInit) => () =>
		new Response(body, { headers: { "content-type": "application/vnd.github.raw+json; charset=utf-8" } });
	const to = (location: string) => () => new Response(null, { status: 301, headers: { location } });
	const w = web({
		[`${API}/contents/src/index.ts?ref=main`]: to(moved),
		[moved]: raw("export const a = 1;\n"),
		[`${API}/contents/logo.png?ref=main`]: raw(Uint8Array.from([0x89, 0x50, 0, 0])),
		[`${API}/contents/src?ref=main`]: json([{ name: "index.ts" }]),
		[`${API}/contents/away.ts?ref=main`]: to("https://elsewhere.example/away.ts"),
		"https://elsewhere.example/away.ts": raw("not asked for"),
	});
	const pages = reader(w);
	const file = (path: string) => pages.read(`https://github.com/acme/tool/blob/main/${path}`);
	const code = await file("src/index.ts");
	assert.equal(code.markdown, "```ts\nexport const a = 1;\n\n```");
	assert.equal(code.url, "https://github.com/acme/tool/blob/main/src/index.ts");
	await assert.rejects(file("logo.png"), /no text file.*gh repo clone acme\/tool$/);
	// A folder, and a redirect to another host: GitHub's own page is asked instead, which isn't there.
	await assert.rejects(file("src"), /HTTP 404/);
	await assert.rejects(file("away.ts"), /HTTP 404/);
	assert.ok(w.calls.some((c) => c.auth !== undefined));
	for (const { url, auth } of w.calls)
		assert.equal(auth !== undefined, url.startsWith("https://api.github.com/"), url);
	assert.ok(!w.calls.some((c) => c.url.includes("elsewhere")));
});

test("a file larger than 5 MB is refused without loading the rest", async () => {
	let sent = 0;
	const endless = new ReadableStream<Uint8Array>({
		pull(controller) {
			sent += 1;
			controller.enqueue(new Uint8Array(1024 * 1024));
		},
	});
	const w = web({ "https://raw.githubusercontent.com/acme/tool/main/big.txt": () => new Response(endless) });
	await assert.rejects(reader(w).read("https://github.com/acme/tool/blob/main/big.txt"), /larger than 5 MB/);
	assert.ok(sent < 9, `${sent} MB were sent`);
});

test("GitHub's API refusing (its hourly limit) falls back to the HTML page", async () => {
	const w = web({
		[API]: () => new Response('{"message":"API rate limit exceeded"}', { status: 403 }),
		"https://github.com/acme/tool": () =>
			new Response(
				`<html><head><title>acme/tool</title></head><body><main><article><h1>Tool</h1><p>${"The readme as GitHub shows it. ".repeat(30)}</p></article></main></body></html>`,
				{ headers: { "content-type": "text/html" } },
			),
	});
	const page = await reader(w).read("https://github.com/acme/tool");
	assert.match(page.markdown, /The readme as GitHub shows it/);
});

test("a PDF: each page's text under its heading, the title from its metadata; a broken one is refused plainly", async () => {
	const w = web({
		"https://p.example/paper.pdf": () =>
			new Response(tinyPdf(["The first page has a sentence of text.", "The second page has another one."]), {
				headers: { "content-type": "application/pdf" },
			}),
		"https://p.example/dl": () => new Response("%PDF-1.4 broken", { headers: { "content-type": "application/pdf" } }),
		"https://p.example/fake.pdf": () =>
			new Response("<html>not a pdf</html>", { headers: { "content-type": "application/octet-stream" } }),
	});
	const pages = reader(w);
	const page = await pages.read("https://p.example/paper.pdf");
	assert.equal(page.title, "Tiny Test");
	assert.match(
		page.markdown,
		/^PDF, 2 pages\.\n\n## Page 1\n\nThe first page has a sentence of text\.\n\n## Page 2\n\nThe second/,
	);
	assert.equal(page.note, undefined);
	await assert.rejects(pages.read("https://p.example/dl"), PageUnavailable);
	await assert.rejects(pages.read("https://p.example/fake.pdf"), /served as a PDF but is none/);
});

test("a PDF in a GitHub repository is read through the raw file", async () => {
	const w = web({
		"https://raw.githubusercontent.com/acme/tool/main/docs/spec.pdf": () =>
			new Response(tinyPdf(["The spec says what the tool does."])),
	});
	const page = await reader(w).read("https://github.com/acme/tool/blob/main/docs/spec.pdf");
	assert.match(page.markdown, /## Page 1\n\nThe spec says what the tool does\./);
});
