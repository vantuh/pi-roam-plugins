// The agents' web tools, offered to the model directly (`direct: true`) under the names models know: `web_search`
// (`search.ts`: DuckDuckGo, then Bing, then Exa) and `web_fetch` (`page.ts`: a page's text as Markdown, read on with
// `offset`). Both are reads, so a restart runs them again. The search's pacing, cooldowns and caches live once per
// worker process (`WEB`), shared by every conversation it runs.

import { arr, described, int, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type DirectTool, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { createPageReader, type PageReader, PageUnavailable } from "./page.ts";
import { SOURCE_NAMES } from "./results.ts";
import { createWebSearch, QUERY_MAX, SearchUnavailable, type WebSearch } from "./search.ts";

/** The search and the page reader one worker process shares. */
const WEB: { readonly search: WebSearch; readonly pages: PageReader } = {
	search: createWebSearch(),
	pages: createPageReader(),
};

const RESULTS_DEFAULT = 8;
const RESULTS_MAX = 20;
const CHARS_DEFAULT = 20_000;
const CHARS_MIN = 1000;
const CHARS_MAX = 100_000;

const SearchRow = obj({ url: str(), title: str(), snippet: opt(str()) });
const SearchOutput = obj({ query: str(), source: str(), results: arr(SearchRow) });
const FetchOutput = obj({
	url: str(),
	title: opt(str()),
	text: str(),
	offset: int(),
	total: int(),
	nextOffset: opt(int()),
});

/** The web tools, built on `web` (the worker's shared one; a test's own). */
export function webTools(web: typeof WEB = WEB): readonly DirectTool[] {
	return [searchTool(web.search), fetchTool(web.pages)];
}

function searchTool(search: WebSearch): DirectTool {
	return defineTool({
		name: "web_search",
		direct: true,
		description:
			"Searches the web and answers the results: title, address and a short snippet each, in the search site's order " +
			"(DuckDuckGo; Bing or Exa when it refuses). Snippets are short and may be old: open the pages you need with " +
			"web_fetch before relying on them, and name the addresses you used. Write a query as you would type it into a " +
			"search box (a few precise words; site:example.com works). Searches are spaced a few seconds apart and the " +
			"same query is answered from a cache, so don't repeat one; when the search says it is limited, don't retry.",
		parameters: obj({
			query: described(str({ min: 1, max: QUERY_MAX }), "What to search for."),
			maxResults: opt(
				described(
					int({ min: 1, max: RESULTS_MAX }),
					`How many results at most (default ${RESULTS_DEFAULT}, up to ${RESULTS_MAX}).`,
				),
			),
		}),
		structuredOutputSchema: SearchOutput,
		replay: "safe",
		execute: async ({ query, maxResults }, _api, context) => {
			try {
				const answer = await search.search(
					{ query, maxResults: maxResults ?? RESULTS_DEFAULT },
					context.abortSignal,
				);
				const results = answer.results.map((row) => ({ ...row }));
				return {
					output: [{ type: "text" as const, text: searchText(query, SOURCE_NAMES[answer.source], results) }],
					structuredOutput: { query, source: answer.source, results },
				};
			} catch (error) {
				if (error instanceof SearchUnavailable) return failed(error.message);
				throw error;
			}
		},
	});
}

function searchText(
	query: string,
	source: string,
	results: readonly { url: string; title: string; snippet?: string }[],
): string {
	if (results.length === 0)
		return `No results for "${query}" (${source}). Try other words, fewer words, or an English query.`;
	const rows = results.map(
		(row, at) => `${at + 1}. ${row.title}\n   ${row.url}${row.snippet === undefined ? "" : `\n   ${row.snippet}`}`,
	);
	return `Results for "${query}" (${source}):\n\n${rows.join("\n\n")}`;
}

function fetchTool(pages: PageReader): DirectTool {
	return defineTool({
		name: "web_fetch",
		direct: true,
		description:
			"Opens a web page (http or https) and answers its text as Markdown: headings, lists, links with their " +
			`addresses, code blocks; scripts, menus and page chrome left out. Long pages come in parts of \`maxChars\` ` +
			`(default ${CHARS_DEFAULT}): the answer ends with the \`offset\` to read on from, and reading on asks the site ` +
			"only once (a 15-minute cache). Plain text, JSON and other text files come as they are; PDFs, images and other " +
			"files are refused (download them with a shell command). Pages that need a login or build their text with " +
			"scripts may come back nearly empty.",
		parameters: obj({
			url: described(str({ min: 1, max: 4000 }), "The page's address (from web_search, the person, or a link)."),
			offset: opt(
				described(int({ min: 0 }), "Where to start in the page's text: the `offset` a previous part ended with."),
			),
			maxChars: opt(
				described(
					int({ min: CHARS_MIN, max: CHARS_MAX }),
					`The most characters to answer (default ${CHARS_DEFAULT}, up to ${CHARS_MAX}).`,
				),
			),
		}),
		structuredOutputSchema: FetchOutput,
		replay: "safe",
		execute: async ({ url, offset, maxChars }, _api, context) => {
			try {
				const page = await pages.read(url, context.abortSignal);
				const from = Math.min(offset ?? 0, page.text.length);
				const to = Math.min(from + (maxChars ?? CHARS_DEFAULT), page.text.length);
				const part = page.text.slice(from, to);
				const value = {
					url: page.url,
					...(page.title === undefined ? {} : { title: page.title }),
					text: part,
					offset: from,
					total: page.text.length,
					...(to < page.text.length ? { nextOffset: to } : {}),
				};
				return { output: [{ type: "text" as const, text: fetchText(value, page.cut) }], structuredOutput: value };
			} catch (error) {
				if (error instanceof PageUnavailable) return failed(error.message);
				throw error;
			}
		},
	});
}

function fetchText(
	page: { url: string; title?: string; text: string; offset: number; total: number; nextOffset?: number },
	cut: boolean,
): string {
	const head = [page.title === undefined ? undefined : `# ${page.title}`, `URL: ${page.url}`]
		.filter((line) => line !== undefined)
		.join("\n");
	const body = page.text === "" ? "(The page has no text to read.)" : page.text;
	const where =
		page.nextOffset !== undefined
			? `[Characters ${page.offset}–${page.nextOffset} of ${page.total}. More: web_fetch with offset ${page.nextOffset}.]`
			: page.offset > 0
				? `[Characters ${page.offset}–${page.total} of ${page.total}: the end of the page.]`
				: undefined;
	const tail = cut ? "[The page is larger than 5 MB: its end was not read.]" : undefined;
	return [head, body, where, tail].filter((part) => part !== undefined).join("\n\n");
}

function failed(text: string) {
	return { output: [{ type: "text" as const, text }], isError: true };
}
