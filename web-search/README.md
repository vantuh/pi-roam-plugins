# Web search

An agent without the web guesses. This plugin gives it two tools, and you need no account and no key:

- **`web_search`** finds pages: title, address and a short snippet of each.
- **`web_fetch`** reads one: the article as clean text, without menus and ads.

There is nothing to set up. Ask something that needs the web, and the agent uses them.

## What it reads

- **Search** asks DuckDuckGo first, Bing when DuckDuckGo refuses, then Exa. Each gets your agent's query, from your
  address.
- **Pages** come as Markdown, long ones in parts.
- **PDFs** as their text, up to 20 MB and 300 pages. A scanned one has no text, and the agent is told so.
- **GitHub** repositories and folders as a description, README and list of files, and a file as it is.

It is polite on purpose. DuckDuckGo blocks an address that asks too much, for up to half an hour, and your browser with it. So requests are spaced, answers are remembered for a while, and a site that says no is left alone.

## Use

- **Turn a tool off** for a place in its Settings, under **Agent tools → Web search**.
- **More GitHub:** with a `GITHUB_TOKEN`, a `GH_TOKEN` or a signed-in `gh`, GitHub allows 5000 requests an hour instead
  of 60, and private repositories show their overview.
- **More Exa:** `EXA_API_KEY` in Pi's environment raises its free rate.

## Limits

- Many searches in a row get slower, or fail for a while, instead of getting you blocked.
- A page built by JavaScript or behind a sign-in may have little to read; the agent is told when it looks so. A page
  behind Cloudflare's bot check is refused.
- Files of a private GitHub repository can't be read, only its overview.
- **`web_fetch` opens addresses on your machine and network too**, such as `localhost`. Turning off an agent's shell
  doesn't close that way.
- Bodies over 5 MB are refused, also a PDF on GitHub.

The search follows [Strata](https://github.com/Niko1221/Strata), the page reading and the pacing
[pi-web-access](https://github.com/nicobailon/pi-web-access).
