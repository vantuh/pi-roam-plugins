# Composer footer layout

Lays out the row under the session composer, with no settings and no agent tools (the web facet only loads
`footer.module.css`):

- **Start:** the model and thinking pickers, then the git branch (`vantuh.branch`).
- **Middle:** tok/s (`vantuh.speed`), the cache hit rate, the context (the built-in figure, or `vantuh.context`'s in its place).
- **End:** where the conversation works (the computer icon), then the usage limits (`vantuh.limits`).

The cost figure (the dollars) is hidden. Turn the plugin off on the Plugins page for the built-in row again.

The built-in row nests where it works and the figures in groups of their own; the stylesheet makes those groups
`display: contents` so each piece is an item of the row, placed by `order`, and the middle and end groups each start
with an automatic margin. When a piece is missing (no branch outside a repository, no tok/s before a long answer) the
others keep their places. The selectors are the transcript's `data-` marks (`data-composer-footer`,
`data-composer-figures`, `data-figure`) and the providers' `data-providers-picker`: a change of those in Pi Roam shows
here as the built-in order again.

The cache figure's popover opens centred over the figure, as the context's and the branch's do.
