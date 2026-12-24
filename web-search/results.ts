// What every search source answers: the results in the source's order, never ranked or filtered here.

/** One result: its address, its title and, when the source gives one, a short text from the page. */
export type SearchResult = { readonly url: string; readonly title: string; readonly snippet?: string };

/** Where results came from, as the tool names it. */
export type SourceId = "duckduckgo" | "bing" | "exa";

/** The sources' names as people know them. */
export const SOURCE_NAMES: Readonly<Record<SourceId, string>> = { duckduckgo: "DuckDuckGo", bing: "Bing", exa: "Exa" };
