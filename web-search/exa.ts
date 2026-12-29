// Exa's hosted MCP server, the second source: one JSON-RPC `tools/call` of `web_search_exa` on `https://mcp.exa.ai/mcp`,
// answered as JSON or as one server-sent event. It works without a key at a small free rate; `EXA_API_KEY` in the
// environment raises it (sent as `x-api-key`). The request and parsing follow OpenCode's Exa provider
// (`packages/core/src/plugin/websearch/exa.ts`). Pure parsing here; the request is `search.ts`'s.

import { dedupe, plain } from "./html.ts";
import type { SearchResult } from "./results.ts";

export const EXA_MCP_URL = "https://mcp.exa.ai/mcp";

/** The longest snippet kept from Exa's page text. */
const SNIPPET_MAX = 600;
/** The longest note of Exa's passed on. */
const NOTE_MAX = 600;

/** The request body: one `tools/call`, no session (Exa's server answers it without `initialize`). */
export function exaRequest(query: string, numResults: number): string {
	return JSON.stringify({
		jsonrpc: "2.0",
		id: 1,
		method: "tools/call",
		params: { name: "web_search_exa", arguments: { query, numResults } },
	});
}

/**
 * What Exa answered: results (`note`: what it says it changed about the query), a refusal for the rate (free quota
 * spent), or an error with its text.
 */
export type ExaAnswer =
	| { readonly kind: "results"; readonly results: SearchResult[]; readonly note?: string }
	| { readonly kind: "limited"; readonly text: string }
	| { readonly kind: "error"; readonly text: string };

/** Reads the response body (JSON, or server-sent events whose `data` holds the JSON-RPC answer). */
export function parseExa(body: string): ExaAnswer {
	const message = rpcMessage(body);
	if (message === undefined) return { kind: "error", text: "Exa sent an answer that could not be read." };
	if (isRecord(message.error))
		return { kind: "error", text: String(message.error.message ?? "Exa could not search.") };
	const result = isRecord(message.result) ? message.result : {};
	const texts = (Array.isArray(result.content) ? result.content : []).flatMap((item) =>
		isRecord(item) && typeof item.text === "string" ? [item.text] : [],
	);
	const text = texts.join("\n") || "Exa could not search.";
	// The free rate's refusal comes as HTTP 200, and not always as an error.
	const meta = isRecord(result._meta) ? result._meta : {};
	if (meta["ai.exa/rateLimited"] === true) return { kind: "limited", text };
	if (result.isError === true) return { kind: /rate limit/i.test(text) ? "limited" : "error", text };
	const results = dedupe(texts.flatMap(resultsOf));
	// Only Exa's own word for it is "nothing found"; anything else without a result is an answer we can't read.
	if (results.length === 0 && !/\bno (?:search )?results found\b/i.test(text))
		return { kind: "error", text: "Exa sent no results that could be read." };
	const note = noteOf(text);
	return note === undefined ? { kind: "results", results } : { kind: "results", results, note };
}

/** The `Note:` lines Exa puts first when it changed the query, such as a `site:` it dropped as nothing matched. */
function noteOf(text: string): string | undefined {
	const lines = /^(?:Note: .+\n?)+/.exec(text)?.[0].replaceAll("Note: ", "");
	return lines === undefined ? undefined : plain(lines).slice(0, NOTE_MAX);
}

/** The results in one text item: Exa's blocks (`Title:`, `URL:`, `Text:`) split by `---`, or older JSON. */
function resultsOf(text: string): SearchResult[] {
	const trimmed = text.trim();
	if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
		try {
			const value: unknown = JSON.parse(trimmed);
			const rows = Array.isArray(value)
				? value
				: isRecord(value) && Array.isArray(value.results)
					? value.results
					: [];
			return rows.flatMap((row) => {
				if (!isRecord(row) || typeof row.url !== "string") return [];
				const body = typeof row.text === "string" ? row.text : typeof row.summary === "string" ? row.summary : "";
				return [result(row.url, typeof row.title === "string" ? row.title : "", body)];
			});
		} catch {
			// Not JSON after all: read it as blocks.
		}
	}
	return trimmed.split(/\n\s*---\s*\n/).flatMap((block) => {
		const url = /^URL:\s*(.+)$/m.exec(block)?.[1]?.trim();
		if (url === undefined || !/^https?:\/\//i.test(url)) return [];
		const title = /^Title:\s*(.+)$/m.exec(block)?.[1]?.trim() ?? "";
		const body = /^(?:Highlights|Text|Summary):\s*\n?([\s\S]*)$/m.exec(block)?.[1] ?? "";
		return [result(url, title === "N/A" ? "" : title, body)];
	});
}

function result(url: string, title: string, body: string): SearchResult {
	const flat = body.replace(/\s+/g, " ").trim();
	const snippet = flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX - 1)}…` : flat;
	const named = title.trim() === "" ? url : title.trim();
	return snippet === "" ? { url, title: named } : { url, title: named, snippet };
}

/** The JSON-RPC answer in `body`: the body itself, or the first `data:` event that carries an id and no method. */
function rpcMessage(body: string): Record<string, unknown> | undefined {
	const answer = (text: string) => {
		const trimmed = text.trim();
		if (!trimmed.startsWith("{")) return undefined;
		try {
			const value: unknown = JSON.parse(trimmed);
			return isRecord(value) && "id" in value && !("method" in value) ? value : undefined;
		} catch {
			return undefined;
		}
	};
	const whole = answer(body);
	if (whole !== undefined) return whole;
	for (const event of body.split(/\r?\n\r?\n/)) {
		const data = event
			.split(/\r?\n/)
			.filter((line) => line.startsWith("data:"))
			.map((line) => line.slice(5).replace(/^ /, ""))
			.join("\n");
		const found = answer(data);
		if (found !== undefined) return found;
	}
	return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
