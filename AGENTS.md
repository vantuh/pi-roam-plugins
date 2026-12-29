# pi-roam-plugins

Personal plugins for [Pi Roam](https://pi.dev). Each folder at the top with a `plugin.json` is one plugin; all share this
`package.json`.

- **Before you build, change or review a plugin, read [`docs/plugin-guide.md`](docs/plugin-guide.md)**: how we build them,
  with a checklist at its end. Then read that plugin's own `README.md` and `AGENTS.md`: Pi doesn't give you those by itself.
- Pi Roam's own docs are in `node_modules/@earendil-works/pi-roam/docs/`, its plugins as source in `plugins/` beside them.
  Look there instead of guessing.
- Before you commit: `npm run format`, `npm run check` and `npm test`. After an update of Pi Roam, and when you change what
  a browser test looks at, run the browser tests too: part 9 of the guide says how.
- Code, texts on the screen, docs and commit messages are in English; commits as in `git log`: `fix(kanban): …`.
