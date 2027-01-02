// What a search comes to: results in the source's order, never ranked or filtered here, or why there are none.

/** One result: its address, its title and, when the source gives one, a short text from the page. */
export type SearchResult = { readonly url: string; readonly title: string; readonly snippet?: string };

/** The sources in the order they are asked, as the tool names them. */
export const SOURCES = ["duckduckgo", "exa"] as const;
export type SourceId = (typeof SOURCES)[number];

/** The sources' names as people know them. */
export const SOURCE_NAMES: Readonly<Record<SourceId, string>> = { duckduckgo: "DuckDuckGo", exa: "Exa" };

/** Why a search gave no results: every source refused, none could be reached, the call was cancelled. */
type SearchFailure = "limited" | "unreachable" | "cancelled";

export class SearchUnavailable extends Error {
	readonly failure: SearchFailure;
	constructor(message: string, failure: SearchFailure, options?: ErrorOptions) {
		super(message, options);
		this.name = "SearchUnavailable";
		this.failure = failure;
	}
}

export const cancelled = (options?: ErrorOptions) =>
	new SearchUnavailable("The search was cancelled.", "cancelled", options);
