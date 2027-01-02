# Building footer

What it does for people is in `README.md`.

- The web facet only loads `footer.module.css`: no settings, no agent tools. Pi Roam lets a plugin replace the row
  (`ComposerFooterView`), but without the pieces other plugins add to it, and with all figures in one piece.
- The built-in row nests where it works and the figures in groups of their own. The stylesheet makes those groups
  `display: contents`, so each piece is an item of the row placed by `order`, and the middle and end groups each start
  with an automatic margin.
- The selectors are the transcript's `data-` marks (`data-composer-footer`, `data-composer-figures`, `data-figure`) and
  the providers' `data-providers-picker`. A change of those in Pi Roam shows as the built-in order again.
- In a composer wider than 64rem the middle stands at the row's very centre, whatever the start and the end hold. It is
  out of the flow and hangs on the cache figure, which has a fixed width: tok/s ends a gap before it, the context starts
  a gap after it. The cache figure stands 2.5rem left of the centre, or the three would look pushed to the right by the
  long context. Without tok/s its place stays empty, so nothing jumps when it comes.
- There the row's `::after` holds the middle's room in the flow, or a long name would run under it. It counts the end as
  the computer icon alone: with the limits in the row the names are cut that much sooner. Narrower than 64rem little would
  be left for them, so the automatic margins stay.
- The row still wraps, as Pi's does, so an error message (`data-error-line`, all the row wide) gets a line of its own.
  One line comes from what the names ask for: a line breaks by an item's `flex-basis`, so theirs is small and they grow,
  the pickers a thousand times faster, up to their own length. With `nowrap` the message would stand beside the icon.
- The container queries have no name: a CSS module's scoping renames `composer`, as Pi's own stylesheets say, and the
  rule never applies. The nearest container is Elanor's `composer`, the panel around the field and the row.
- `test/narrow.test.ts` (a phone) and `test/wide.test.ts` look at the row in a browser.
- Up to 40rem Pi hides the cache figure and the context's number; with no tok/s either, nothing carries the middle's
  margin.
- With a phone's More button in the row (`data-composer-more`), the row is centred instead of on its baseline: the icon
  has none, and its dots hung above the words.
- With no limits in the row (a phone keeps them in More), the computer icon (`data-sessions-location`) ends it and gets
  4px after it, or it stuck out past the field's edge.
- The cache figure's popover opens centred over the figure, as the context's and the branch's do.
