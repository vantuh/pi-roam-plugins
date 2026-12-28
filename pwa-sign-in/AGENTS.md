# Building pwa-sign-in

What it does for people is in `README.md`.

- Pi Roam keeps a browser's sign-in in `localStorage`, and a Home Screen app has storage of its own. The link's path and
  token are opened at the page's own address, inside the app.
- The theme plugin doesn't run on a signed-out page, so its colours are kept here: crust behind a surface1 frame, mauve
  while writing, red for a refused link, a filled mauve button. Mocha for dark, Latte for light, by the theme last seen
  in this browser, else the device's. Change them together with `../theme`.
