# Web search

Gives a session's agents two tools, offered to the model directly under the names models know:

- **`web_search({ query, maxResults? })`**: the results (title, address, snippet) in the search site's order.
  DuckDuckGo's plain result page first (its lite page when that gives nothing), Bing's result page when DuckDuckGo
  refuses or can't be reached, Exa's hosted MCP server (`https://mcp.exa.ai/mcp`) last. None needs an account;
  `EXA_API_KEY` in Pi's environment raises Exa's free rate (sent as `x-api-key`).
- **`web_fetch({ url, offset?, maxChars? })`**: a page's text as light Markdown (headings, lists, links made absolute,
  code blocks; scripts, menus and page chrome left out; the `<main>` or `<article>` when the page has one). Long pages
  come in parts: the answer ends with the `offset` to read on from, and reading on asks the site only once (a 15-minute
  cache). Text, JSON and other text files come as they are; PDFs, images and other files are refused.

Scripts may call both too (`tools.web_search(...)`): they answer `{ query, source, results }` and
`{ url, title?, text, offset, total, nextOffset? }`.

## Manners

After [Strata](https://github.com/Niko1221/Strata)'s keyless search (MIT), because DuckDuckGo refuses a program that
asks too fast:

- a browser's User-Agent and the page's own request shape (Referer, Origin, Sec-Fetch-*);
- one request at a time per source, 2.5 to 4 s apart, at most 8 a minute (Exa: 1 to 1.5 s, 20 a minute);
- the same query is answered from a 30-minute cache;
- a source that refuses (202/403/418/429, a challenge page, Exa's rate limit) gets no request for a cooldown that
  doubles each time (1, 2, 4 … 10 minutes; `Retry-After` honoured);
- a timeout, a network error or a 5xx gets one retry, then the next source;
- when every source refuses, the tool's error tells the model not to retry.

The pacing, cooldowns and caches are kept once per worker process, shared by its conversations.

## Switches

The web tools kind (`vantuh.web-search.tools`, one of the agent tools, seeded in Pi as "Web search") has one switch per
tool (`web_search`, `web_fetch`) and `manage`; a place overrides Pi's or hides it (Settings → Agent tools). Its own
tools are in `vantuh__web_search__tools` (`make`, `config`, `switch`).

## Files

| File | Job |
| --- | --- |
| `search.ts` | the sources in order, pacing, cooldowns, cache, the messages for the model |
| `ddg.ts`, `bing.ts`, `exa.ts` | each source's request shape and parser (pure) |
| `page.ts` | `web_fetch`'s GET, body bound (5 MB), HTML to Markdown, cache |
| `tools.ts` | the two direct tools |
| `worker.ts` | the part giving them through the switches thing in effect |
| `server.ts`, `web.tsx` | the switches' value and their Settings page |

Tests: `node --test "web-search/test/*.test.ts"` (a fake web and a fake clock; nothing leaves the machine).
