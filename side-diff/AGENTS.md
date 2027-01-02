# Building side-diff

What it does for people is in `README.md`.

- `changes.ts` reads what an edit changed, `side-diff.tsx` draws it, `web.tsx` has the card around it.
- It replaces the card of the `edit` tool. The rest of the card (its words "Edited README.md", description, summary) is
  pi.tools' own, copied, because pi.tools does not export it: compare it after a Pi Roam update.
- Pi Roam keeps the first card for a tool by plugin name, so the plugin is named `diff.side-by-side`, before `pi.tools`,
  and not `vantuh.*` as the others.
