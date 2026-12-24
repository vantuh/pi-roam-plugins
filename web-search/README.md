# Web search

Gives a session's agents two tools, offered to the model directly under the names models know:

- **`web_search({ query, maxResults? })`**: the results (title, address, snippet) in the search site's order.
  DuckDuckGo's plain result page first, Bing's result page when DuckDuckGo
  refuses or can't be reached, Exa's hosted MCP server (`https://mcp.exa.ai/mcp`) last. None needs an account;
  `EXA_API_KEY` in Pi's environment raises Exa's free rate (sent as `x-api-key`).
- **`web_fetch({ url, offset?, maxChars? })`**: a page's main content as Markdown, after pi-durable-agent's
  `fetch_content` and pi-web-access's `extract.ts`:
  - Markdown is asked for first (`Accept: text/markdown`: many docs sites answer it, Cloudflare's and React's among
    them); a short Markdown answer is asked again as a browser asks, and the longer one is kept.
  - HTML: linkedom, then Readability, then Turndown, links made absolute and inline `data:` images replaced by their
    alt; menus, sidebars and footers are left out first. When Readability keeps under 500 characters, under half the
    page's visible text, or leaves out the opening paragraph of the page's `<main>` (it keeps one of many `<section>`s,
    as on MDN), Defuddle's article is taken if it has half again as much text or that opening; with no article at all,
    the page's `<main>` or whole body. A result that still looks short carries a note (built by JavaScript, or only
    part of the visible text).
  - Cloudflare's bot check ("Just a moment…") is refused plainly instead of read as the page.
  - A PDF (served as one, or as a download named `.pdf`) comes as its text, page by page under `## Page n`, through
    unpdf (PDF.js without a browser): up to 20 MB and 300 pages; a scanned PDF (pages of images, no text) says so.
  - GitHub (`github.ts`): a repository or folder address gives the repository's description and facts, its README,
    then its files (two levels, or one when that is too many; at most 300), through GitHub's API; a file address gives
    the file raw from `raw.githubusercontent.com` (code fenced with its language, Markdown as it is, a PDF as above).
    The API's token is `GITHUB_TOKEN`, `GH_TOKEN`, else the GitHub CLI's (`gh auth token`): 5000 requests an hour and
    private repositories instead of 60 an hour. When the API refuses, the HTML page is read. Issues, pull requests
    and other GitHub pages are read as pages.
  - The charset comes from a BOM, then `Content-Type`, then a `<meta>`, else UTF-8.
  - At most 40 000 characters a call and never past the harness's 50 KiB and 2000 lines: the answer ends with the
    `offset` to read on from, and reading on asks the site only once (a 15-minute cache). Text, Markdown and JSON come
    as they are; other types are refused before the body is read, a body over 5 MB (a PDF over 20 MB) is refused, 30 s
    timeout.
  - linkedom and Defuddle are imported as their self-contained builds (`linkedom/worker`, `defuddle`): their package
    entries require the optional `canvas` addon, which Pi's bundler can't resolve. unpdf is `chord.external` in the
    repository's `package.json` (loaded from `node_modules` when the worker runs): it imports PDF.js dynamically,
    which a plugin's bundle may not.

Scripts may call both too (`tools.web_search(...)`): they answer `{ query, source, results }` and
`{ url, title?, text, offset, total, nextOffset? }`.

## Manners

After [Strata](https://github.com/Niko1221/Strata)'s keyless search (MIT), with DuckDuckGo's budget from
[pi-web-access](https://github.com/nicobailon/pi-web-access) (MIT), whose tests found that DuckDuckGo blocks the whole
IP, browsers included, for 7 to 30 minutes once too many searches come from it (2 s apart: after 3 to 34; 10 s apart
and at most 10 in 10 minutes: 60 searches from three processes with no block):

- a browser's User-Agent and the page's own request shape (Referer, Origin, Sec-Fetch-*);
- per source one request at a time, spaced and budgeted: DuckDuckGo 10 to 11.5 s apart and 10 in 10 minutes, Bing
  5 s and 20 in 10 minutes, Exa 1 s and 20 a minute (Bing's and Exa's are guesses);
- a source whose next free slot is more than 20 s away is passed over for that search;
- a source that refuses (a bot check, 403/429, a challenge page, Exa's rate limit) gets no request for a cooldown
  that doubles each time (DuckDuckGo 30 minutes up to 2 hours, Bing 10 minutes up to 1 hour, Exa 1 minute up to 1
  hour; `Retry-After` honoured), kept in `~/.cache/vantuh-web-search/cooldowns.json` so every worker process sees it;
- Exa's per-second limit (a 429 asking to wait 5 s or less) is waited out, twice at most;
- the same query is answered from a 30-minute cache;
- a timeout, a network error or a 5xx gets one retry, then the next source; a DuckDuckGo page with no results to read
  (and no "no results" notice) is the next source's turn;
- when every source refuses, the tool's error tells the model not to retry.

The pacing and caches are kept once per worker process, shared by its conversations; the cooldowns across them.

## Switches

The web tools kind (`vantuh.web-search.tools`, one of the agent tools, seeded in Pi as "Web search") has one switch per
tool (`web_search`, `web_fetch`) and `manage`; a place overrides Pi's or hides it (Settings → Agent tools). Its own
tools are in `vantuh__web_search__tools` (`make`, `config`, `switch`).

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
