# Kiro ACP

Kiro's models as a model provider (provider `kiro-acp` in the picker), driven over `kiro-cli acp` on this machine by
the local [`@vantuh/pi-kiro-acp`](../../../pi-kiro-acp) package. Pi keeps the conversation and the tools: Kiro sees the
session's own tools over the package's in-process MCP server, never its built-ins.

## For people

- **Add it:** a place's Settings (Global for every session), + New → Model provider → Kiro, then Make. There is no
  key: `kiro-cli` signs in by itself (`kiro-cli login` on this machine).
- **Its Settings:** its models, "Models last refreshed" with Refresh models (Manage). The list is what `kiro-cli` lists
  for the signed-in account, kept across restarts; until the first discovery the package's built-in list stands in.
- **Thinking level** maps to Kiro's effort (`off` turns thinking off on models that offer it).

## Rules

- **The catalog** is one per Pi: the server starts a `kiro-cli acp`, asks a new session for its models and stops it.
  A list older than a day is discovered again at the server's start; a failed discovery keeps the list it had.
- **Requests** run on the session's worker: one `kiro-cli acp` per conversation (Durable's provider session id), so a
  conversation resumes its Kiro session across worker restarts while its history still matches. Kiro runs in the
  session's folder when it is on this machine, else in the home folder.
- **Lifetime:** the worker stopping (idle for 5 minutes, archived, a plugin apply) closes the provider, which stops every
  `kiro-cli` it started.
- **No prompt cache:** Kiro reports none over ACP, so the provider never warms one (every request spends credits).
- **Not here (yet):** pi-kiro-acp's usage footer, `/kiro-usage` and the context breakdown are pi-coding-agent
  features.

## Configuration

The package is a dependency, `file:../pi-kiro-acp` in the repository's `package.json`, installed as a copy
(`.npmrc`'s `install-links=true`) so it resolves this repository's `@earendil-works/pi-ai` when it is bundled. Build it
there first (`npm run build`: the `./provider` subpath is its `dist/`), and run `npm install` here again after a change
to it.
