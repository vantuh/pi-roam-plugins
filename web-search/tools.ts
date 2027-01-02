// The agents' web tools, offered to the model directly (`direct: true`) under the names models know: `web_search`
// (`search/`: DuckDuckGo, then Exa) and `web_fetch` (`fetch/`: a page's text as Markdown, read on with `offset`). Both
// are reads, so a restart runs them again. The search's pacing, cooldowns and caches live once per worker process
// (`WEB`), shared by every conversation it runs.

import { arr, described, int, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type DirectTool, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { createPageReader, type PageReader, PageUnavailable } from "./fetch/page.ts";
import { CHARS_MAX, OUTPUT_LIMITS, pagePart, partText } from "./fetch/paging.ts";
import { SearchUnavailable, SOURCE_NAMES } from "./search/results.ts";
import { createWebSearch, QUERY_MAX, type WebSearch } from "./search/search.ts";

/** The search and the page reader one worker process shares. */
const WEB: { readonly search: WebSearch; readonly pages: PageReader } = {
	search: createWebSearch(),
	pages: createPageReader(),
};

const RESULTS_DEFAULT = 8;
const RESULTS_MAX = 20;
const CHARS_MIN = 1000;

const SearchRow = obj({ url: str(), title: str(), snippet: opt(str()) });
const SearchOutput = obj({ query: str(), source: str(), results: arr(SearchRow), note: opt(str()) });
const FetchOutput = obj({
	url: str(),
	title: opt(str()),
	text: str(),
	offset: int(),
	total: int(),
	nextOffset: opt(int()),
	note: opt(str()),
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
			"(DuckDuckGo; Exa when it refuses or is asked too much). Snippets are short and may be old: open the pages you " +
			"need with web_fetch before relying on them, and name the addresses you used. Write a query as you would type " +
			"it into a search box (a few precise words; site:example.com works). Searches are spaced about 10 seconds apart " +
			"and the same query is answered from a cache, so don't repeat one; when the search says it is limited, don't " +
			"retry.",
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
				const { source, note } = answer;
				const results = answer.results.map((row) => ({ ...row }));
				const noted = note === undefined ? "" : `\n\n${SOURCE_NAMES[source]} notes: ${note}`;
				return {
					output: [{ type: "text" as const, text: searchText(query, SOURCE_NAMES[source], results) + noted }],
					structuredOutput: { query, source, results, ...(note === undefined ? {} : { note }) },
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
			"Opens one public web page (http or https) and answers its main content as Markdown (the article, not the " +
			"menus, ads or page chrome), with links made absolute. A long page is cut short: the answer ends with the " +
			"`offset` to call again with, and reading on asks the site only once (a 15-minute cache). Plain text, Markdown " +
			"and JSON come as they are; a PDF as its text, page by page. A GitHub repository or folder address gives its " +
			"description, file list and README; a GitHub file address gives the file raw. Images, archives and other files " +
			"are refused (download them with a shell command). A page built by JavaScript or behind a login may have no " +
			"readable text. For current facts, web_search first.",
		outputLimits: OUTPUT_LIMITS,
		parameters: obj({
			url: described(
				str({ min: 1, max: 4000 }),
				"The http(s) page to read (from web_search, the person, or a link).",
			),
			offset: opt(
				described(int({ min: 0 }), "Character offset into the Markdown, to continue a page that was cut short."),
			),
			maxChars: opt(
				described(
					int({ min: CHARS_MIN, max: CHARS_MAX }),
					`The most characters to answer (default and most ${CHARS_MAX}).`,
				),
			),
		}),
		structuredOutputSchema: FetchOutput,
		replay: "safe",
		execute: async ({ url, offset, maxChars }, _api, context) => {
			try {
				const page = await pages.read(url, context.abortSignal);
				const part = pagePart(page, offset ?? 0, maxChars ?? CHARS_MAX);
				return { output: [{ type: "text" as const, text: partText(part) }], structuredOutput: { ...part } };
			} catch (error) {
				if (error instanceof PageUnavailable) return failed(error.message);
				throw error;
			}
		},
	});
}

function failed(text: string) {
	return { output: [{ type: "text" as const, text }], isError: true };
}
