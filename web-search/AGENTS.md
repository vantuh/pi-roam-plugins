# Building web-search

What it does for people is in `README.md`.

## The tools

Offered to the model directly, under the names models know. Scripts may call both too.

- `web_search({ query, maxResults? })` answers `{ query, source, results }`.
- `web_fetch({ url, offset?, maxChars? })` answers `{ url, title?, text, offset, total, nextOffset?, note? }`; `note` says
  that the text looks incomplete, that a PDF looks scanned, or that only its first 300 pages were read.

The web tools kind (`vantuh.web-search.tools`, seeded in Pi as "Web search") has one switch per tool and `manage`; a
place overrides Pi's or hides it. Its own tools are in `vantuh__web_search__tools` (`make`, `config`, `switch`).

## Search

DuckDuckGo's plain result page, then Bing's, then Exa's hosted MCP server (`https://mcp.exa.ai/mcp`; `EXA_API_KEY` sent
as `x-api-key`). After Strata's keyless search, with DuckDuckGo's budget from pi-web-access, whose tests found that
DuckDuckGo blocks the whole IP, browsers included, for 7 to 30 minutes once too many searches come from it (2 s apart:
after 3 to 34; 10 s apart and at most 10 in 10 minutes: 60 searches from three processes with no block):

- a browser's User-Agent and the page's own request shape (Referer, Origin, Sec-Fetch-*);
- per source the starts are spaced and counted: DuckDuckGo 10 to 11.5 s apart and 10 in 10 minutes, Bing 5 s and 20 in
  10 minutes, Exa 1 s and 20 a minute (Bing's and Exa's are guesses). A slow request can still run when the next starts;
- a source whose next free slot is more than 20 s away is passed over for that search;
- a source that refuses (a bot check, 403/429, a challenge page, Exa's rate limit) gets no request for a cooldown that
  doubles each time (DuckDuckGo 30 minutes up to 2 hours, Bing 10 minutes up to 1 hour, Exa 1 minute up to 1 hour;
  `Retry-After` honoured), kept in `~/.cache/vantuh-web-search/cooldowns.json` so every worker process sees it;
- Exa's per-second limit (a 429 asking to wait 5 s or less) is waited out, twice at most;
- the same query is answered from a 30-minute cache;
- a timeout, a network error or a 5xx gets one retry, then the next source; a DuckDuckGo page with no results to read
  (and no "no results" notice) is the next source's turn;
- when every source refuses, the tool's error tells the model not to retry.

The pacing and caches are kept once per worker process, shared by its conversations; the cooldowns across them.

## Fetch

- Markdown is asked for first (`Accept: text/markdown`: many docs sites answer it); a short Markdown answer is asked again
  as a browser asks, and the longer one is kept.
- HTML: linkedom, then Readability, then Turndown, links made absolute, inline `data:` images replaced by their alt;
  menus, sidebars and footers are left out first. When Readability keeps under 500 characters, under half the page's
  visible text, or leaves out the opening paragraph of the page's `<main>` (it keeps one of many `<section>`s, as on
  MDN), Defuddle's article is taken if it has half again as much text or that opening; with no article at all, the page's
  `<main>` or whole body.
- Cloudflare's bot check ("Just a moment…") is refused plainly instead of read as the page.
- A PDF (served as one, or as a download named `.pdf`) comes page by page under `## Page n`, through unpdf.
- GitHub (`github.ts`): an overview goes through the API (two levels of files, or one when that is too many; at most 300),
  a file through `raw.githubusercontent.com`, without the token, at most 5 MB, a PDF too. When the API refuses, the HTML
  page is read. Issues, pull requests and other GitHub pages are read as pages.
- The charset comes from a BOM, then `Content-Type`, then a `<meta>`, else UTF-8.
- At most 40 000 characters a call and never past the harness's 50 KiB and 2000 lines: the answer ends with the `offset`
  to read on from, and reading on asks the site only once (a 15-minute cache). Other types than text, Markdown, JSON,
  HTML and PDF are refused before the body is read; a body over 5 MB (a PDF over 20 MB) is refused; 30 s timeout.
- No guard against private addresses, on purpose: agents usually have bash and curl anyway.
- linkedom is imported as its self-contained build (`linkedom/worker`): its package entry requires the optional `canvas`
  addon, which Pi's bundler can't resolve. `defuddle/node` is avoided for the same reason. unpdf is `chord.external` in
  the repository's `package.json` (loaded from `node_modules` when the worker runs): it imports PDF.js dynamically, which
  a plugin's bundle may not.

## Files

| File | Job |
| --- | --- |
| `search.ts` | the sources in order, pacing, cooldowns, cache, the messages for the model |
| `ddg.ts`, `bing.ts`, `exa.ts`, `html.ts` | each source's request shape and parser (pure) |
| `page.ts` | `web_fetch`'s GET, charset, HTML to Markdown, paging within the output limits, cache |
| `github.ts`, `pdf.ts` | GitHub repositories, folders and files; a PDF's text |
| `tools.ts` | the two direct tools |
| `worker.ts` | the part giving them through the switches thing in effect |
| `server.ts`, `web.tsx` | the switches' value and their Settings page |

Tests: `node --test "web-search/test/*.test.ts"` (a fake web and a fake clock; nothing leaves the machine).
